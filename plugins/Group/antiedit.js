import { getGroupFeature, setGroupFeature } from '../../handlers/features.js';
import { getGroupMetadata, isSenderAdmin } from '../../lib/utils.js';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'antiedit',
    description: 'Expose edited messages or kick the sender',
    category: 'Group',
    ownerOnly: false,
    usage: 'antiedit <off|delete|kick>',
    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Groups only.');
        const metadata = await getGroupMetadata(sock, jid);
        if (!(await isSenderAdmin(sock, jid, m.key.participant, metadata))) return ctx.reply('❌ Admin only.');

        const action = args[0]?.toLowerCase();
        const current = getGroupFeature(jid, 'antiedit') || 'off';

        if (!action) return ctx.reply(`✏️ *Anti-Edit*\nCurrent: *${current.toUpperCase()}*\nUsage: \`${getPrefix()}antiedit off|delete|kick\``);
        if (action === 'off') return (setGroupFeature(jid, 'antiedit', 'off'), ctx.reply('❌ Anti-Edit Disabled.'));
        if (action === 'delete' || action === 'on') return (setGroupFeature(jid, 'antiedit', 'delete'), ctx.reply('🗑️ Anti-Edit: EXPOSE enabled (sends original text back).'));
        if (action === 'kick') return (setGroupFeature(jid, 'antiedit', 'kick'), ctx.reply('🚫 Anti-Edit: KICK enabled.'));
        return ctx.reply('❌ Invalid option.');
    }
};