import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

const API = 'https://prexzyapis.com/ssweb/webss?url=';

function normalizeUrl(input) {
    if (!input) return null;
    let u = input.trim();
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    try {
        const parsed = new URL(u);
        if (!parsed.hostname.includes('.')) return null;
        return parsed.toString();
    } catch { return null; }
}

export default {
    command: 'ss',
    aliases: ['screenshot', 'webss', 'ssweb'],
    description: 'Screenshot a website',
    category: 'Tools',
    ownerOnly: false,
    usage: 'ss <url>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const target = normalizeUrl(args[0]);

        if (!target) {
            return ctx.reply(`📸 *Website Screenshot*\n\nUsage: \`${prefix}ss <url>\`\nExample: \`${prefix}ss https://google.com\``);
        }

        const apiUrl = API + encodeURIComponent(target);
        
        try {
            await ctx.react('📸');
            await ctx.reply(`📸 Capturing *${target}*... please wait`);

            const res = await axios.get(apiUrl, {
                responseType: 'arraybuffer',
                timeout: 45000,
                headers: { 'User-Agent': 'Mozilla/5.0' },
                validateStatus: () => true
            });

            const ct = res.headers['content-type'] || '';

            if (res.status < 200 || res.status >= 300) {
                await ctx.react('❌');
                return ctx.reply(`⚠️ Screenshot API returned status ${res.status}.`);
            }

            // If it's an image, send it
            if (ct.startsWith('image/')) {
                const buf = Buffer.from(res.data);
                await sock.sendMessage(m.key.remoteJid, {
                    image: buf,
                    caption: `📸 *Screenshot*\n🌐 ${target}`
                }, { quoted: m });
                await ctx.react('✅');
                return;
            }

            // If it's JSON, it probably returned a hosted image URL
            if (ct.includes('application/json')) {
                const json = JSON.parse(Buffer.from(res.data).toString('utf-8'));
                if (json?.url && /^https?:\/\//.test(json.url)) {
                    await sock.sendMessage(m.key.remoteJid, {
                        image: { url: json.url },
                        caption: `📸 *Screenshot*\n🌐 ${target}`
                    }, { quoted: m });
                    await ctx.react('✅');
                    return;
                }
                await ctx.react('❌');
                return ctx.reply(`⚠️ API error: ${json?.error || json?.message || 'unknown'}`);
            }

            await ctx.react('❌');
            return ctx.reply(`⚠️ Unexpected response type from API (${ct}).`);

        } catch (err) {
            console.error('[screenshot error]', err);
            await ctx.react('❌');
            if (err.code === 'ECONNABORTED' || err.message.includes('timeout')) {
                return ctx.reply('⏱️ Screenshot request timed out. The site may be slow — try again.');
            }
            return ctx.reply(`⚠️ Screenshot failed: ${err.message}`);
        }
    }
};