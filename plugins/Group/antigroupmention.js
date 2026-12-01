import { getGroupFeature, setGroupFeature } from '../../handlers/features.js';
import { getGroupMetadata, isSenderAdmin } from '../../lib/utils.js';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'antigroupmention',
    description: 'Block, delete, or kick users for status updates that mention the whole group',
    category: 'Group',
    ownerOnly: false,
    usage: 'antigroupmention <off|delete|kick>',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const prefix = getPrefix();

        if (!jid.endsWith('@g.us')) {
            return ctx.reply('❌ This command only works in groups.');
        }

        try {
            const metadata = await getGroupMetadata(sock, jid);
            const senderIsAdmin = await isSenderAdmin(sock, jid, m.key.participant, metadata);
            if (!senderIsAdmin) return ctx.reply('❌ Only group admins can use this.');

            const action = args[0]?.toLowerCase();
            
            // Handle legacy 'true' boolean from old data
            let current = getGroupFeature(jid, 'antigroupmention') || 'off';
            if (current === true) current = 'delete';

            if (!action) {
                return ctx.reply(
                    `🛡️ *Anti-Group Mention*\n\n` +
                    `*Current:* ${String(current).toUpperCase()}\n\n` +
                    `*Usage:*\n` +
                    `\`${prefix}antigroupmention off\` — disabled\n` +
                    `\`${prefix}antigroupmention delete\` — delete status only\n` +
                    `\`${prefix}antigroupmention kick\` — delete + kick the sender\n\n` +
                    `_Triggers when someone posts a status that tags the whole group._`
                );
            }

            if (action === 'off') {
                setGroupFeature(jid, 'antigroupmention', 'off');
                return ctx.reply('❌ *Anti-Group Mention Disabled*\n\nGroup status mentions are now allowed.');
            }

            if (action === 'delete' || action === 'on') {
                setGroupFeature(jid, 'antigroupmention', 'delete');
                return ctx.reply('🗑️ *Anti-Group Mention: DELETE*\n\nStatuses mentioning the group will be deleted automatically.');
            }

            if (action === 'kick') {
                setGroupFeature(jid, 'antigroupmention', 'kick');
                return ctx.reply('🚫 *Anti-Group Mention: KICK*\n\nStatuses mentioning the group will be deleted and the sender removed.');
            }

            return ctx.reply(`❌ Invalid option. Use \`${prefix}antigroupmention off|delete|kick\``);
        } catch (err) {
            await ctx.reply(`❌ Error: ${err.message}`);
        }
    }
};