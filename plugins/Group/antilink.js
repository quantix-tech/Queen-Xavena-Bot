import { getGroupFeature, setGroupFeature } from '../../handlers/features.js';
import { getGroupMetadata, isSenderAdmin } from '../../lib/utils.js';
import { getPrefix } from '../../lib/config.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FEATURES_FILE = path.join(__dirname, '..', '..', 'database', 'features.json');

// Helper to load and save the whitelist
function loadFeatures() {
    try {
        return JSON.parse(fs.readFileSync(FEATURES_FILE, 'utf-8'));
    } catch {
        return { groups: {}, global: {} };
    }
}
function saveFeatures(data) {
    fs.writeFileSync(FEATURES_FILE, JSON.stringify(data, null, 2));
}

export default {
    command: 'antilink',
    description: 'Manage anti-link protection and whitelisted domains',
    category: 'Group',
    ownerOnly: false,
    usage: 'antilink <off|warn|kick> | antilink whitelist <add|remove|list> <domain>',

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
        const current = getGroupFeature(jid, 'antilink') || 'off';

        // ─── WHITELIST MANAGEMENT ───
        if (action === 'whitelist') {
            const subAction = args[1]?.toLowerCase();
            const domain = args[2]?.toLowerCase();
            
            const data = loadFeatures();
            if (!data.global) data.global = {};
            if (!data.global.antilink_whitelist) data.global.antilink_whitelist = [];
            const wl = data.global.antilink_whitelist;

            if (subAction === 'list') {
                if (wl.length === 0) return ctx.reply('📭 *Whitelist* is empty.');
                return ctx.reply(`✅ *Whitelisted Domains:*\n\n${wl.map((d, i) => `${i + 1}. ${d}`).join('\n')}`);
            }

            if (!domain) {
                return ctx.reply(`❌ Please provide a domain (e.g., twitter.com)`);
            }

            if (subAction === 'add') {
                if (wl.includes(domain)) return ctx.reply(`ℹ️ *${domain}* is already whitelisted.`);
                wl.push(domain);
                saveFeatures(data);
                return ctx.reply(`✅ *Added to Whitelist:* ${domain}\n\nLinks containing this domain will now be ignored by anti-link.`);
            }

            if (subAction === 'remove') {
                const idx = wl.indexOf(domain);
                if (idx === -1) return ctx.reply(`ℹ️ *${domain}* is not in the whitelist.`);
                wl.splice(idx, 1);
                saveFeatures(data);
                return ctx.reply(`❌ *Removed from Whitelist:* ${domain}`);
            }
            
            return ctx.reply(`❌ Invalid sub-action. Use: \`${prefix}antilink whitelist add <domain>\``);
        }

        // ─── MODE TOGGLE ───
        if (!action) {
            return ctx.reply(
                `🔗 *Anti-Link*\n\n` +
                `*Current:* ${current.toUpperCase()}\n\n` +
                `*Usage:*\n` +
                `\`${prefix}antilink off\` — disabled\n` +
                `\`${prefix}antilink warn\` — warn + delete\n` +
                `\`${prefix}antilink kick\` — delete + kick\n\n` +
                `*Whitelist:*\n` +
                `\`${prefix}antilink whitelist add tiktok.com\`\n` +
                `\`${prefix}antilink whitelist list\``
            );
        }

        if (action === 'off') {
            setGroupFeature(jid, 'antilink', 'off');
            return ctx.reply('❌ *Anti-Link Disabled*');
        }

        if (action === 'warn') {
            setGroupFeature(jid, 'antilink', 'warn');
            return ctx.reply('⚠️ *Anti-Link: WARN*\n\nLinks will be deleted and users warned.');
        }

        if (action === 'kick') {
            setGroupFeature(jid, 'antilink', 'kick');
            return ctx.reply('🚫 *Anti-Link: KICK*\n\nLinks will be deleted and users kicked.');
        }

        return ctx.reply(`❌ Invalid option. Use \`${prefix}antilink off|warn|kick\``);
    }
};