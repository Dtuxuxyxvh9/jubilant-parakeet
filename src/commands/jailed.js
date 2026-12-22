'use strict';

const { renderImageCommand } = require('./image');
const { command } = require('./_shared');

module.exports = {
    category: 'fun',
    aliases: ['jail'],
    data: command('jailed', 'Put someone behind jail bars')
        .addUserOption((opt) => opt.setName('user').setDescription('User to jail').setRequired(false))
        .addAttachmentOption((opt) => opt.setName('image').setDescription('Optional image attachment').setRequired(false)),
    execute(interaction, ctx) {
        return renderImageCommand(interaction, ctx, [], 'jail');
    },
    executePrefix(message, args, ctx) {
        return renderImageCommand(message, ctx, args, 'jail');
    },
};
