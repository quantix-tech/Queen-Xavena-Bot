import { getPrefix } from '../../lib/config.js';
import { isBotAdmin } from '../../lib/utils.js';
import { store } from '../../lib/vvstore.js'; // We need access to the raw store to filter by JID

export default {
    command: 'purge',
    description: 'Delete the last N messages in the chat',
    category: 'Group',
    ownerOnly: false,
    usage: 'purge <count>',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const prefix = getPrefix();
        
        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Only works in groups.');
        if (!(await isBotAdmin(sock, jid))) return ctx.reply('❌ I need to be admin to purge messages.');

        const count = parseInt(args[0]);
        if (isNaN(count) || count < 1 || count > 50) {
            return ctx.reply(`🧹 *Purge Command*\n\nUsage: \`${prefix}purge <count>\`\nExample: \`${prefix}purge 10\`\n\n_Note: Max 50 messages at a time._`);
        }

        await ctx.react('🧹');

        try {
            // 1. Get all cached message IDs for this group
            // The store is a Map where values are { message, jids }
            const messagesToDelete = [];
            
            // Iterate through the store (we need to look at it backwards to get the newest ones)
            const entries = Array.from(store.entries()).reverse(); 
            
            for (const [id, data] of entries) {
                // Check if the message belongs to this group
                const isMatch = [...data.jids].some(j => j === jid.split('@')[0]);
                if (isMatch) {
                    messagesToDelete.push(id);
                }
                if (messagesToDelete.length >= count) break;
            }

            if (messagesToDelete.length === 0) {
                return ctx.reply('📭 No recent messages found in the cache to purge. (Messages are only cached from when the bot started).');
            }

            await ctx.reply(`🧹 Deleting ${messagesToDelete.length} messages...`);

            let deleted = 0;
            for (const msgId of messagesToDelete) {
                try {
                    await sock.sendMessage(jid, { 
                        delete: { remoteJid: jid, fromMe: false, id: msgId } 
                    });
                    deleted++;
                    // Small delay to prevent WhatsApp rate limits
                    await new Promise(r => setTimeout(r, 200)); 
                } catch (err) {
                    // Ignore if message is already deleted or too old
                }
            }

            // Delete the purge command itself
            await sock.sendMessage(jid, { delete: m.key });

            await ctx.reply(`✅ *Purge Complete*\n\nSuccessfully deleted *${deleted}* messages.`);

        } catch (err) {
            console.error('[purge]', err);
            await ctx.reply(`❌ Failed to purge: ${err.message}`);
        }
    }
};