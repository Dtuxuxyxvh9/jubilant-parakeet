'use strict';

const { renderImageCommand } = require('./image');
const { command } = require('./_shared');

module.exports = {
    category: 'fun',
    aliases: ['bounty'],
    data: command('wanted', 'Create a classic Wanted poster for someone')
        .addUserOption((opt) => opt.setName('user').setDescription('User to put on a poster').setRequired(false))
        .addAttachmentOption((opt) => opt.setName('image').setDescription('Optional image attachment').setRequired(false)),
    execute(interaction, ctx) {
        return renderImageCommand(interaction, ctx, [], 'wanted');
    },
    executePrefix(message, args, ctx) {
        return renderImageCommand(message, ctx, args, 'wanted');
    },
};
