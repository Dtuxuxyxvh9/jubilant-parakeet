'use strict';

const crypto = require('node:crypto');
const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    MessageFlags,
    SectionBuilder,
    SeparatorBuilder,
    TextDisplayBuilder,
    ThumbnailBuilder,
} = require('discord.js');
const config = require('../config');
const emojis = require('../emojis');
const { TTLCache } = require('../core/cache');
const { safeUrl } = require('../core/format');
const { formatTimestamp } = require('../core/duration');
const stores = require('../core/stores');
const { say } = require('../handlers/guards');

const proposals = new TTLCache({ ttlMs: 120_000, maxSize: 2000 });
const withEmoji = (emoji, text) => (emoji ? `${emoji} ${text}` : text);

function makeButton(customId, label, style, emoji) {
    const btn = new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
    if (emoji) btn.setEmoji(emoji);
    return btn;
}

function buildStatusCard(user, rel) {
    const c = new ContainerBuilder().setAccentColor(config.bot.color);
    const thumb = safeUrl(user.displayAvatarURL?.({ size: 256 }));
    const title = `### ${withEmoji(emojis.statsMembership || emojis.like, `${user.displayName || user.username}'s Family`)}`;
    if (thumb) {
        c.addSectionComponents(new SectionBuilder()
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(title))
            .setThumbnailAccessory(new ThumbnailBuilder().setURL(thumb)));
    } else {
        c.addTextDisplayComponents(new TextDisplayBuilder().setContent(title));
    }
    c.addSeparatorComponents(new SeparatorBuilder());

    const spouseLine = rel.spouseId
        ? `${withEmoji(emojis.add || emojis.like, `**Partner:** <@${rel.spouseId}>`)} (married ${formatTimestamp(rel.marriedAt, 'R')})`
        : '**Partner:** Single';
    const parentLine = rel.parents.length
        ? `${withEmoji(emojis.catGeneral || emojis.dot, `**Parents:** ${rel.parents.map((id) => `<@${id}>`).join(', ')}`)}`
        : '**Parents:** None';
    const childrenLine = rel.children.length
        ? `${withEmoji(emojis.statsMembership || emojis.dot, `**Adopted Children:** ${rel.children.map((id) => `<@${id}>`).join(', ')}`)}`
        : '**Adopted Children:** None';

    c.addTextDisplayComponents(new TextDisplayBuilder().setContent([spouseLine, parentLine, childrenLine].join('\n')));

    return {
        components: [c],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [], repliedUser: false },
    };
}

function createProposal({ type, proposer, target }) {
    const token = crypto.randomBytes(6).toString('hex');
    proposals.set(token, { type, proposerId: proposer.id, targetId: target.id });

    const isMarry = type === 'marry';
    const c = new ContainerBuilder().setAccentColor(config.bot.color)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `### ${withEmoji(isMarry ? (emojis.add || emojis.like) : (emojis.catGeneral || emojis.gwy), isMarry ? 'Marriage Proposal' : 'Adoption Request')}`,
        ))
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(
            isMarry
                ? `<@${proposer.id}> is proposing to <@${target.id}>! Will you accept?`
                : `<@${proposer.id}> wants to adopt <@${target.id}>! Will you accept?`,
        ))
        .addActionRowComponents(new ActionRowBuilder().addComponents(
            makeButton(`rel:accept:${token}`, 'Accept', ButtonStyle.Success, emojis.check),
            makeButton(`rel:decline:${token}`, 'Decline', ButtonStyle.Danger, emojis.cross),
        ));

    return {
        components: [c],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { users: [target.id], repliedUser: false },
    };
}

async function handleRelationshipInteraction(interaction) {
    const [, action, token] = interaction.customId.split(':');
    const proposal = proposals.get(token);
    if (!proposal) {
        return say(interaction, 'This request has expired.', { emoji: emojis.warn });
    }
    if (interaction.user.id !== proposal.targetId) {
        return say(interaction, `Only <@${proposal.targetId}> can respond to this request.`, { emoji: emojis.warn });
    }

    proposals.delete(token);
    const c = new ContainerBuilder().setAccentColor(config.bot.color);

    if (action === 'decline') {
        c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            withEmoji(emojis.cross, `<@${proposal.targetId}> declined <@${proposal.proposerId}>'s ${proposal.type === 'marry' ? 'proposal' : 'adoption request'}.`),
        ));
        return interaction.update({ components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
    }

    if (proposal.type === 'marry') {
        const pRel = stores.getRelationship(proposal.proposerId);
        const tRel = stores.getRelationship(proposal.targetId);
        if (pRel.spouseId || tRel.spouseId) {
            c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                withEmoji(emojis.warn, 'One of you is already married!'),
            ));
            return interaction.update({ components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
        }
        await stores.marryUsers(proposal.proposerId, proposal.targetId);
        c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `### ${withEmoji(emojis.verified || emojis.like, 'Just Married!')}\n<@${proposal.proposerId}> and <@${proposal.targetId}> are now happily married!`,
        ));
        return interaction.update({ components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { users: [proposal.proposerId, proposal.targetId] } });
    }

    if (proposal.type === 'adopt') {
        const parentRel = stores.getRelationship(proposal.proposerId);
        const childRel = stores.getRelationship(proposal.targetId);
        if (parentRel.spouseId === proposal.targetId || parentRel.parents.includes(proposal.targetId)) {
            c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                withEmoji(emojis.warn, 'Cannot complete this adoption due to an existing family relationship.'),
            ));
            return interaction.update({ components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
        }
        if (childRel.parents.length >= 2) {
            c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                withEmoji(emojis.warn, `<@${proposal.targetId}> already has 2 parents!`),
            ));
            return interaction.update({ components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
        }
        await stores.adoptUser(proposal.proposerId, proposal.targetId);
        c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `### ${withEmoji(emojis.check, 'Adoption Complete!')}\n<@${proposal.proposerId}> has officially adopted <@${proposal.targetId}>!`,
        ));
        return interaction.update({ components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { users: [proposal.proposerId, proposal.targetId] } });
    }

    return null;
}

module.exports = {
    buildStatusCard,
    createProposal,
    handleRelationshipInteraction,
};
