import { getGroupFeature, setGroupFeature } from '../../handlers/features.js';
import { getGroupMetadata, isSenderAdmin } from '../../lib/utils.js';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'antichannel',
    description: 'Delete or kick users for sharing WhatsApp Channel messages',
    category: 'Group',
    ownerOnly: false,
    usage: 'antichannel <off|delete|kick>',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const prefix = getPrefix();

        if (!jid.endsWith('@g.us')) {
            return ctx.reply('❌ This command only works in groups.');
        }

        const metadata = await getGroupMetadata(sock, jid);
        if (!(await isSenderAdmin(sock, jid, m.key.participant, metadata))) {
            return ctx.reply('❌ Admin only.');
        }

        const action = args[0]?.toLowerCase();
        const current = getGroupFeature(jid, 'antichannel') || 'off';

        if (!action) {
            return ctx.reply(
                `📢 *Anti-Channel*\n\n` +
                `*Current:* ${current.toUpperCase()}\n\n` +
                `*Usage:*\n` +
                `\`${prefix}antichannel off\` — disabled\n` +
                `\`${prefix}antichannel delete\` — delete channel shares\n` +
                `\`${prefix}antichannel kick\` — delete + kick the sender`
            );
        }

        if (action === 'off') {
            setGroupFeature(jid, 'antichannel', 'off');
            return ctx.reply('❌ *Anti-Channel Disabled*\n\nChannel shares are now allowed.');
        }

        if (action === 'delete' || action === 'on') {
            setGroupFeature(jid, 'antichannel', 'delete');
            return ctx.reply('🗑️ *Anti-Channel: DELETE*\n\nChannel shares will be deleted automatically.');
        }

        if (action === 'kick') {
            setGroupFeature(jid, 'antichannel', 'kick');
            return ctx.reply('🚫 *Anti-Channel: KICK*\n\nChannel shares will be deleted and the sender removed.');
        }

        return ctx.reply(`❌ Invalid option. Use \`${prefix}antichannel off|delete|kick\``);
    }
};