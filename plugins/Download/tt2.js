import fs from 'fs';
import os from 'os';
import path from 'path';
import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

const MAX_VIDEO_BYTES = 95 * 1024 * 1024;

const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
    'Accept': '*/*',
    'Referer': 'https://www.tiktok.com/',
};

function cleanTitle(t) {
    return String(t || 'tiktok')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
        .replace(/[^a-z0-9 _-]/gi, '')
        .trim().slice(0, 80) || 'tiktok';
}

// Get watermarked video URL from tikwm - wmplay = OFFICIAL watermark
async function getTikTokWM(tiktokUrl) {
    const api = `https://www.tikwm.com/api/?url=${encodeURIComponent(tiktokUrl)}&hd=1`;
    const { data } = await axios.get(api, { headers: HEADERS, timeout: 25000 });

    if (!data || data.code !== 0 || !data.data) {
        throw new Error(data?.msg || 'TikTok API failed. Link may be private / deleted / region blocked.');
    }

    const d = data.data;
    return {
        // OFFICIAL WATERMARK VERSIONS - in order
        videoUrls: [d.wmplay, d.play, d.wmplay_hd].filter(Boolean),
        // wmplay = watermark, play = no watermark (fallback only)
        title: d.title || 'tiktok',
        author: d.author?.nickname || d.author?.unique_id || 'unknown',
        authorId: d.author?.unique_id || '',
        duration: d.duration || 0,
        isPhoto: d.images && d.images.length > 0,
        images: d.images || [],
        music: d.music_info?.play || '',
    };
}

export default {
    command: 'tt2',
    aliases: ['tiktokwm', 'tiktok2', 'ttwm'],
    description: 'Download TikTok WITH official watermark',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'tiktok2 <tiktok link>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const input = args.join(' ').trim();

        if (!input) {
            return ctx.reply(`*TikTok2 - WITH Watermark*\n\nUsage:\n\`${prefix}tiktok2 <tiktok link>\`\n\nThis gives you the OFFICIAL TikTok watermark version.\nFor no-watermark, use \`${prefix}tiktok <link>\``);
        }

        if (!/^https?:\/\//i.test(input) || !input.toLowerCase().includes('tiktok')) {
            return ctx.reply('Send a valid TikTok link.\nExample: `https://www.tiktok.com/@user/video/123...`');
        }

        await ctx.reply('🔍 Downloading TikTok WITH watermark...');
        try {
            const info = await getTikTokWM(input);
            const title = cleanTitle(info.title);

            // PHOTO slideshow - TikTok photos have no video, send images
            if (info.isPhoto) {
                await ctx.reply(`📸 This is a photo post (${info.images.length} images), sending...`);
                for (let i = 0; i < Math.min(info.images.length, 10); i++) {
                    const imgRes = await axios.get(info.images[i], { responseType: 'arraybuffer', timeout: 30000, headers: HEADERS });
                    await sock.sendMessage(m.key.remoteJid, {
                        image: Buffer.from(imgRes.data),
                        caption: i === 0 ? `*${info.title}*\n👤 @${info.authorId}\n🔗 ${input}` : undefined
                    }, { quoted: m });
                }
                await ctx.react('✅');
                return;
            }

            let lastErr;
            let buffer = null;
            let usedUrl = '';

            // Try wmplay first (watermarked), then others
            for (const videoUrl of info.videoUrls) {
                try {
                    console.log('[tiktok2] trying:', videoUrl.slice(0, 100));
                    const res = await axios.get(videoUrl, {
                        responseType: 'arraybuffer',
                        timeout: 120000,
                        headers: HEADERS,
                        maxContentLength: MAX_VIDEO_BYTES,
                        maxBodyLength: MAX_VIDEO_BYTES,
                        validateStatus: () => true,
                    });
                    if (res.status !== 200) { lastErr = new Error(`Video CDN returned ${res.status}`); continue; }
                    const buf = Buffer.from(res.data);
                    if (buf.length < 100 * 1024) { lastErr = new Error('Video too small'); continue; }
                    if (buf.toString('utf8', 0, 15).includes('<html')) continue;
                    buffer = buf;
                    usedUrl = videoUrl;
                    break;
                } catch (e) {
                    console.log('[tiktok2] try failed:', e.message);
                    lastErr = e; continue;
                }
            }

            if (!buffer) throw lastErr || new Error('Failed to download video.');

            console.log('[tiktok2] sent watermarked:', usedUrl.includes('wmplay') || usedUrl.includes('watermark') ? 'YES watermark' : 'fallback');

            const fileName = `${title}.mp4`;
            const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qx-tt2-'));
            try {
                fs.writeFileSync(path.join(tmp, fileName), buffer);
                await sock.sendMessage(m.key.remoteJid, {
                    video: buffer,
                    mimetype: 'video/mp4',
                    fileName,
                    caption: `*${info.title}*\n👤 @${info.authorId} (${info.author})\n⏱️ ${info.duration}s\n🔗 ${input}`
                }, { quoted: m });
            } finally { fs.rmSync(tmp, { recursive: true, force: true }); }

            await ctx.react('✅');
            return;

        } catch (e) {
            console.error('[tiktok2]', e.message);
            await ctx.react('❌');
            return ctx.reply(`🚫 *TIKTOK2 ERROR*\n\n${e.message}`);
        }
    }
};