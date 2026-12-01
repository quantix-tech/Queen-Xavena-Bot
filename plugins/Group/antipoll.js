import { getGroupFeature, setGroupFeature } from '../../handlers/features.js';
import { getGroupMetadata, isSenderAdmin } from '../../lib/utils.js';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'antipoll',
    description: 'Delete or kick users for creating polls',
    category: 'Group',
    ownerOnly: false,
    usage: 'antipoll <off|delete|kick>',
    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Groups only.');
        const metadata = await getGroupMetadata(sock, jid);
        if (!(await isSenderAdmin(sock, jid, m.key.participant, metadata))) return ctx.reply('❌ Admin only.');

        const action = args[0]?.toLowerCase();
        const current = getGroupFeature(jid, 'antipoll') || 'off';

        if (!action) return ctx.reply(`📊 *Anti-Poll*\nCurrent: *${current.toUpperCase()}*\nUsage: \`${getPrefix()}antipoll off|delete|kick\``);
        if (action === 'off') return (setGroupFeature(jid, 'antipoll', 'off'), ctx.reply('❌ Anti-Poll Disabled.'));
        if (action === 'delete' || action === 'on') return (setGroupFeature(jid, 'antipoll', 'delete'), ctx.reply('🗑️ Anti-Poll: DELETE enabled.'));
        if (action === 'kick') return (setGroupFeature(jid, 'antipoll', 'kick'), ctx.reply('🚫 Anti-Poll: KICK enabled.'));
        return ctx.reply('❌ Invalid option.');
    }
};