import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

const IMAGE_EXT = /\.(jpe?g|png|gif|webp|bmp)(\?.*)?$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|mkv|m4v)(\?.*)?$/i;

function detectPlatform(url) {
    const u = url.toLowerCase();
    if (u.includes('reddit.com') || u.includes('redd.it')) return 'reddit';
    if (u.includes('spotify.com')) return 'spotify';
    if (u.includes('youtube.com') || u.includes('youtu.be')) return 'youtube';
    if (u.includes('instagram.com')) return 'instagram';
    if (u.includes('tiktok.com')) return 'tiktok';
    if (IMAGE_EXT.test(url)) return 'image';
    if (VIDEO_EXT.test(url)) return 'video';
    return 'unknown';
}

async function downloadDirect(url) {
    const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 60000,
        maxContentLength: 200 * 1024 * 1024,
        headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    const ct = String(res.headers['content-type'] || '').toLowerCase();
    return { buffer: Buffer.from(res.data), contentType: ct };
}

export default {
    command: 'aio',
    aliases: ['allinone', 'auto'],
    description: 'Auto-detect platform and download',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'aio <url>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const url = args[0];
        if (!url || !/^https?:\/\//i.test(url)) {
            return ctx.reply(`🤖 *AIO Downloader*\n\nUsage: \`${prefix}aio <url>\`\n\nAuto-detects YouTube, Instagram, TikTok, Reddit, Spotify, and direct media URLs.`);
        }

        const platform = detectPlatform(url);
        await ctx.react('🔍');

        try {
            if (platform === 'reddit') {
                await ctx.reply(`🔀 Detected *Reddit* → using \`${prefix}reddit\``);
                const mod = await import('./reddit.js');
                return mod.default.execute(sock, m, [url], ctx);
            }
            if (platform === 'spotify') {
                await ctx.reply(`🔀 Detected *Spotify* → using \`${prefix}spotify\``);
                const mod = await import('./spotify.js');
                return mod.default.execute(sock, m, [url], ctx);
            }
            if (platform === 'youtube') {
                return ctx.reply(`🎵 YouTube link detected.\n\nUse \`${prefix}play <url>\` for audio.`);
            }
            if (platform === 'instagram') {
                return ctx.reply(`📸 Instagram link detected.\n\nUse \`${prefix}igprofile <url>\` for profile, or \`${prefix}play\` if it's a reel.`);
            }
            if (platform === 'tiktok') {
                return ctx.reply(`🎵 TikTok link detected.\n\n_Note: TikTok video downloader isn't installed yet — try \`${prefix}play\` if you have it configured for TikTok._`);
            }
            if (platform === 'image' || platform === 'video') {
                const { buffer, contentType } = await downloadDirect(url);
                const isImage = contentType.startsWith('image/');
                const isVideo = contentType.startsWith('video/');
                if (isImage) {
                    await sock.sendMessage(m.key.remoteJid, { image: buffer }, { quoted: m });
                } else if (isVideo) {
                    await sock.sendMessage(m.key.remoteJid, { video: buffer }, { quoted: m });
                } else {
                    await sock.sendMessage(m.key.remoteJid, {
                        document: buffer,
                        fileName: url.split('/').pop().split('?')[0] || 'file',
                        mimetype: contentType || 'application/octet-stream'
                    }, { quoted: m });
                }
                return ctx.react('✅');
            }
            return ctx.reply(`❌ Unknown platform for *${url}*.`);
        } catch (err) {
            console.error('[aio]', err.message);
            await ctx.react('❌');
            await ctx.reply(`❌ Failed: ${err.message}`);
        }
    }
};