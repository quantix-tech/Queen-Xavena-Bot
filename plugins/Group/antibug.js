import { getPrefix } from '../../lib/config.js';
import {
    getGroupFeature, setGroupFeature,
    getGlobalFeature, setGlobalFeature
} from '../../handlers/features.js';
import { isOwner, isSudo, isSenderAdmin } from '../../lib/utils.js';

const ACTIONS = ['off', 'delete', 'warn', 'kick'];

function displayGroup(jid) {
    const f = getGroupFeature(jid, 'antibug');
    if (f === false || f === undefined || f === null) return 'OFF';
    if (f === true) return 'DELETE';
    return String(f).toUpperCase();
}

function displayDm() {
    const f = getGlobalFeature('antibug_dm');
    if (f === false || f === undefined || f === null) return 'DELETE'; // original default: enabled
    if (f === true) return 'DELETE';
    return String(f).toUpperCase();
}

export default {
    command: 'antibug',
    aliases: ['anti-bug', 'bugguard', 'abug'],
    description: 'Detect oversized or malformed interactive bug payloads',
    category: 'Group',
    ownerOnly: false,
    usage: 'antibug <off|delete|warn|kick> | antibug dm <action>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const isGroup = jid.endsWith('@g.us');
        const sub = args[0]?.toLowerCase();
        const sub2 = args[1]?.toLowerCase();

        // ─── Permission check ───
        let allowed = false;
        try {
            if (isGroup) {
                const isAdmin = await isSenderAdmin(sock, jid, m.key.participant);
                allowed = isAdmin || await isOwner(m, sock) || await isSudo(m, sock);
            } else {
                allowed = await isOwner(m, sock) || await isSudo(m, sock);
            }
        } catch (e) {}

        if (!allowed) {
            return ctx.reply('❌ Only the owner, sudo, or a group admin can use this command.');
        }

        // ─── DM config (only owner/sudo) ───
        if (sub === 'dm') {
            let isOwnerOrSudo = false;
            try {
                isOwnerOrSudo = await isOwner(m, sock) || await isSudo(m, sock);
            } catch (e) {}
            if (!isOwnerOrSudo) {
                return ctx.reply('❌ Only the owner or sudo can configure DM antibug.');
            }
            if (!sub2 || !ACTIONS.includes(sub2)) {
                return ctx.reply(`🛡️ *AntiBug — DM Config*\n\n*Current:* ${displayDm()}\n\nUsage: \`${prefix}antibug dm <off|delete|warn|kick>\`\n\n_Applies to all DMs globally._`);
            }
            setGlobalFeature('antibug_dm', sub2);
            return ctx.reply(`✅ *AntiBug DM* set to *${sub2.toUpperCase()}*`);
        }

        // ─── Status (no args) ───
        if (!sub) {
            let text = `🛡️ *AntiBug Status*\n\n`;
            if (isGroup) text += `▸ *This group:* ${displayGroup(jid)}\n`;
            text += `▸ *All DMs:* ${displayDm()}\n\n`;
            text += `*Actions:*\n`;
            text += `\`off\` — disabled\n`;
            text += `\`delete\` — silently delete flagged messages\n`;
            text += `\`warn\` — delete + warn (3 strikes = kick)\n`;
            text += `\`kick\` — delete + kick immediately\n\n`;
            text += `*Usage:*\n`;
            if (isGroup) {
                text += `\`${prefix}antibug <action>\` — this group\n`;
                text += `\`${prefix}antibug dm <action>\` — all DMs (owner only)\n`;
            } else {
                text += `\`${prefix}antibug <action>\` — all DMs\n`;
            }
            return ctx.reply(text);
        }

        // ─── Group/DM action ───
        if (ACTIONS.includes(sub)) {
            if (isGroup) {
                setGroupFeature(jid, 'antibug', sub);
                return ctx.reply(`✅ *AntiBug (Group)* set to *${sub.toUpperCase()}*`);
            } else {
                setGlobalFeature('antibug_dm', sub);
                return ctx.reply(`✅ *AntiBug (DM)* set to *${sub.toUpperCase()}*`);
            }
        }

        return ctx.reply(`❌ Unknown option.\n\nUse \`${prefix}antibug\` for help.`);
    }
};