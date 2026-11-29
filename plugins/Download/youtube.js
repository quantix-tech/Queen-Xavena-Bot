import axios from 'axios';
import yts from 'yt-search';
import { getPrefix } from '../../lib/config.js';

const YT_URL_RE = /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i;

function extractId(url) {
    const m = url.match(YT_URL_RE);
    return m ? m[1] : null;
}

function pickVideoUrl(d) {
    if (!d) return null;
    const cands = [
        d.video, d.videoUrl, d.video_url, d.url, d.download_url, d.downloadUrl,
        d.mp4, d.hd, d.sd, d.link,
        d.result?.video, d.result?.url, d.result?.download_url, d.result?.downloadUrl, d.result?.mp4,
        d.data?.video, d.data?.url, d.data?.download_url, d.data?.downloadUrl, d.data?.mp4,
    ];
    for (const c of cands) {
        if (typeof c === 'string' && /^https?:\/\//.test(c)) return c;
    }
    return null;
}

function pickMeta(d, fallbackTitle) {
    const root = d?.data || d?.result || d || {};
    return {
        title: root.title || root.name || fallbackTitle || 'YouTube Video',
        author: root.author || root.channel || root.uploader || '',
        duration: root.duration || root.length || root.timestamp || '',
        thumbnail: root.thumbnail || root.image || root.thumb || '',
    };
}

async function validateVideoUrl(url) {
    try {
        const res = await axios.head(url, { timeout: 15000, maxRedirects: 5, validateStatus: () => true });
        const ct = String(res.headers?.['content-type'] || '').toLowerCase();
        if (ct.includes('text/html') || ct.includes('application/json')) return false;
        return res.status < 400;
    } catch {
        return false;
    }
}

const strategies = [
    async (url) => {
        const { data } = await axios.get(`https://eliteprotech-apis.zone.id/ytmp4?url=${encodeURIComponent(url)}`, { timeout: 45000 });
        const video = pickVideoUrl(data);
        if (!video) throw new Error('eliteprotech: no url');
        return { video, ...pickMeta(data) };
    },
    async (url) => {
        const { data } = await axios.get(`https://apis.davidcyril.name.ng/download/ytmp4?url=${encodeURIComponent(url)}`, { timeout: 45000 });
        const video = pickVideoUrl(data);
        if (!video) throw new Error('davidcyril: no url');
        return { video, ...pickMeta(data) };
    },
    async (url) => {
        const { data } = await axios.get(`https://api.agatz.xyz/api/ytmp4?url=${encodeURIComponent(url)}`, { timeout: 45000 });
        const video = pickVideoUrl(data);
        if (!video) throw new Error('agatz: no url');
        return { video, ...pickMeta(data) };
    }
];

async function downloadYt(url) {
    let lastErr;
    for (const strategy of strategies) {
        try {
            const r = await strategy(url);
            if (r?.video && await validateVideoUrl(r.video)) return r;
        } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('All providers failed');
}

export default {
    command: 'yt',
    aliases: ['youtube', 'ytv', 'ytmp4'],
    description: 'Search or download YouTube videos',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'yt <url|query>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const input = args.join(' ').trim();

        if (!input) {
            return ctx.reply(`📺 *YouTube*\n\nUsage:\n\`${prefix}yt <url>\` to download\n\`${prefix}yt <query>\` to search`);
        }

        // ─── DOWNLOAD MODE ───
        if (YT_URL_RE.test(input)) {
            const videoId = extractId(input);
            const cleanUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : input;

            await ctx.react('⏳');
            try {
                const r = await downloadYt(cleanUrl);
                await sock.sendMessage(m.key.remoteJid, {
                    video: { url: r.video },
                    mimetype: 'video/mp4',
                    caption: `📺 *${r.title}*${r.author ? `\n👤 ${r.author}` : ''}${r.duration ? `\n⏱️ ${r.duration}` : ''}`
                }, { quoted: m });
                await ctx.react('✅');
            } catch (err) {
                console.error('[yt download]', err.message);
                await ctx.react('❌');
                await ctx.reply('❌ Download failed. The video may be private, age-restricted, or all providers are down.');
            }
            return;
        }

        // ─── SEARCH MODE ───
        try {
            await ctx.react('🔍');
            const r = await yts(input);
            const videos = (r?.videos || []).slice(0, 5);

            if (!videos.length) {
                await ctx.react('❌');
                return ctx.reply('❌ No results found.');
            }

            let response = `📺 *YouTube Results*\n\n`;
            videos.forEach((v, i) => {
                const views = v.views ? `👁️ ${(v.views / 1000).toFixed(1)}K` : '';
                response += `${i + 1}. *${v.title}*\n   👤 ${v.author?.name || 'Unknown'} ${views} ⏱️ ${v.timestamp}\n   🔗 ${v.url}\n\n`;
            });
            response += `_Reply with \`${prefix}yt <link>\` to download_`;

            await ctx.reply(response);
            await ctx.react('✅');
        } catch (err) {
            console.error('[yt search]', err.message);
            await ctx.react('❌');
            await ctx.reply('❌ Search failed. Try again.');
        }
    }
};