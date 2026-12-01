import { getGroupFeature, setGroupFeature } from '../../handlers/features.js';
import { getGroupMetadata, isSenderAdmin } from '../../lib/utils.js';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'antireaction',
    description: 'Remove reactions or kick users for reacting',
    category: 'Group',
    ownerOnly: false,
    usage: 'antireaction <off|delete|kick>',
    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Groups only.');
        const metadata = await getGroupMetadata(sock, jid);
        if (!(await isSenderAdmin(sock, jid, m.key.participant, metadata))) return ctx.reply('❌ Admin only.');

        const action = args[0]?.toLowerCase();
        const current = getGroupFeature(jid, 'antireaction') || 'off';

        if (!action) return ctx.reply(`❤️ *Anti-Reaction*\nCurrent: *${current.toUpperCase()}*\nUsage: \`${getPrefix()}antireaction off|delete|kick\``);
        if (action === 'off') return (setGroupFeature(jid, 'antireaction', 'off'), ctx.reply('❌ Anti-Reaction Disabled.'));
        if (action === 'delete' || action === 'on') return (setGroupFeature(jid, 'antireaction', 'delete'), ctx.reply('🗑️ Anti-Reaction: DELETE enabled.'));
        if (action === 'kick') return (setGroupFeature(jid, 'antireaction', 'kick'), ctx.reply('🚫 Anti-Reaction: KICK enabled.'));
        return ctx.reply('❌ Invalid option.');
    }
};