import { getGroupFeature, setGroupFeature } from '../../handlers/features.js';
import { getGroupMetadata, isSenderAdmin } from '../../lib/utils.js';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'antilocation',
    description: 'Delete or kick users for sharing locations',
    category: 'Group',
    ownerOnly: false,
    usage: 'antilocation <off|delete|kick>',
    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Groups only.');
        const metadata = await getGroupMetadata(sock, jid);
        if (!(await isSenderAdmin(sock, jid, m.key.participant, metadata))) return ctx.reply('❌ Admin only.');

        const action = args[0]?.toLowerCase();
        const current = getGroupFeature(jid, 'antilocation') || 'off';

        if (!action) return ctx.reply(`📍 *Anti-Location*\nCurrent: *${current.toUpperCase()}*\nUsage: \`${getPrefix()}antilocation off|delete|kick\``);
        if (action === 'off') return (setGroupFeature(jid, 'antilocation', 'off'), ctx.reply('❌ Anti-Location Disabled.'));
        if (action === 'delete' || action === 'on') return (setGroupFeature(jid, 'antilocation', 'delete'), ctx.reply('🗑️ Anti-Location: DELETE enabled.'));
        if (action === 'kick') return (setGroupFeature(jid, 'antilocation', 'kick'), ctx.reply('🚫 Anti-Location: KICK enabled.'));
        return ctx.reply('❌ Invalid option.');
    }
};