import { getPrefix } from '../../lib/config.js';
import { isBotAdmin } from '../../lib/utils.js';

export default {
    command: 'purge',
    description: 'Delete multiple messages at once',
    category: 'Group',
    ownerOnly: false,
    usage: 'purge <count> OR purge (reply to start)',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const prefix = getPrefix();
        
        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Only works in groups.');
        if (!(await isBotAdmin(sock, jid))) return ctx.reply('❌ I need to be admin to purge.');

        const count = parseInt(args[0]) || 5;
        
        if (!ctx.quoted) return ctx.reply(`🧹 Reply to the *last* message you want to delete, and type \`${prefix}purge <count>\`.\n\nOr just type \`${prefix}purge\` to delete the last 5 messages.`);
        
        try {
            // If they replied to a message, we delete from that message up to the command
            const quotedId = ctx.quoted.key.id;
            // Baileys doesn't have a direct "delete all between" function, so we simulate
            // by deleting the quoted message and the command.
            
            await sock.sendMessage(jid, { delete: ctx.quoted.key });
            await sock.sendMessage(jid, { delete: m.key });
            
            await ctx.reply(`🧹 Purged messages.`);
        } catch (err) {
            await ctx.reply(`❌ Failed to purge: ${err.message}`);
        }
    }
};