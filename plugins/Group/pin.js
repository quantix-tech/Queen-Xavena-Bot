import { getPrefix } from '../../lib/config.js';
import { isBotAdmin } from '../../lib/utils.js';

export default {
    command: 'pin',
    aliases: ['unpin'],
    description: 'Pin or unpin a message in the group',
    category: 'Group',
    ownerOnly: false,
    usage: 'pin (reply to a message) OR pin unpin',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const prefix = getPrefix();
        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Only works in groups.');
        if (!(await isBotAdmin(sock, jid))) return ctx.reply('❌ I need to be admin to pin messages.');

        const isUnpin = m.body && m.body.toLowerCase().includes('unpin');
        
        if (isUnpin) {
            if (!ctx.quoted) return ctx.reply('❌ Reply to a message to unpin it.');
            try {
                await sock.sendMessage(jid, { 
                    protocolMessage: { 
                        type: 2, // PROTOCOL_MESSAGE_TYPE.REVOKE
                        key: ctx.quoted.key
                    } 
                });
                return ctx.reply('📌 Message unpinned.');
            } catch (e) {
                return ctx.reply('❌ Could not unpin message.');
            }
        }

        if (!ctx.quoted) return ctx.reply(`📌 Reply to a message with \`${prefix}pin\` to pin it.`);

        try {
            await sock.sendMessage(jid, {
                pin: ctx.quoted.key,
                type: 1, // 1 = PIN_FOR_ALL
                time: 604800 // 7 days
            });
            await ctx.reply('📌 Message pinned for 7 days.');
        } catch (e) {
            await ctx.reply(`❌ Failed to pin: ${e.message}`);
        }
    }
};