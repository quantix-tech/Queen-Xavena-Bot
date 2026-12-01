import { getGroupFeature, setGroupFeature } from '../../handlers/features.js';
import { getGroupMetadata, isSenderAdmin } from '../../lib/utils.js';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'antidocument',
    description: 'Delete or kick users for sending documents',
    category: 'Group',
    ownerOnly: false,
    usage: 'antidocument <off|delete|kick>',
    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Groups only.');
        const metadata = await getGroupMetadata(sock, jid);
        if (!(await isSenderAdmin(sock, jid, m.key.participant, metadata))) return ctx.reply('❌ Admin only.');

        const action = args[0]?.toLowerCase();
        const current = getGroupFeature(jid, 'antidocument') || 'off';

        if (!action) return ctx.reply(`📄 *Anti-Document*\nCurrent: *${current.toUpperCase()}*\nUsage: \`${getPrefix()}antidocument off|delete|kick\``);
        if (action === 'off') return (setGroupFeature(jid, 'antidocument', 'off'), ctx.reply('❌ Anti-Document Disabled.'));
        if (action === 'delete' || action === 'on') return (setGroupFeature(jid, 'antidocument', 'delete'), ctx.reply('🗑️ Anti-Document: DELETE enabled.'));
        if (action === 'kick') return (setGroupFeature(jid, 'antidocument', 'kick'), ctx.reply('🚫 Anti-Document: KICK enabled.'));
        return ctx.reply('❌ Invalid option.');
    }
};