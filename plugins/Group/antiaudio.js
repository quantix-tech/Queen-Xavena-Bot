import { getGroupFeature, setGroupFeature } from '../../handlers/features.js';
import { getGroupMetadata, isSenderAdmin } from '../../lib/utils.js';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'antiaudio',
    description: 'Manage anti-audio protection',
    category: 'Group',
    ownerOnly: false,
    usage: 'antiaudio <off|delete|kick>',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const prefix = getPrefix();
        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Only works in groups.');

        const metadata = await getGroupMetadata(sock, jid);
        if (!(await isSenderAdmin(sock, jid, m.key.participant, metadata))) return ctx.reply('❌ Admin only.');

        const action = args[0]?.toLowerCase();
        const current = getGroupFeature(jid, 'antiaudio') || 'off';

        if (!action) {
            return ctx.reply(`🎵 *Anti-Audio*\n\n*Current:* ${current.toUpperCase()}\n\n\`${prefix}antiaudio off|delete|kick\``);
        }

        if (action === 'off') {
            setGroupFeature(jid, 'antiaudio', 'off');
            return ctx.reply('❌ Anti-Audio Disabled.');
        }
        if (action === 'delete' || action === 'on') {
            setGroupFeature(jid, 'antiaudio', 'delete');
            return ctx.reply('🗑️ Anti-Audio: DELETE enabled.');
        }
        if (action === 'kick') {
            setGroupFeature(jid, 'antiaudio', 'kick');
            return ctx.reply('🚫 Anti-Audio: KICK enabled.');
        }
        return ctx.reply('❌ Invalid option.');
    }
};