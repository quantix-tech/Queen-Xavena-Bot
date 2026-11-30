import fs from 'fs';
import os from 'os';
import path from 'path';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { getPrefix } from '../../lib/config.js';

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': 'https://www.capcut.com/',
};

function cleanTitle(t) {
    return String(t || 'capcut')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
        .replace(/[^a-z0-9 _-]/gi, '')
        .trim().slice(0, 80) || 'capcut';
}

// Resolve short link https://www.capcut.com/t/... -> full template-detail link
async function resolveUrl(url) {
    try {
        const res = await axios.get(url, {
            headers: HEADERS,
            timeout: 20000,
            maxRedirects: 10,
            validateStatus: () => true,
        });
        // axios follows redirects, final URL is in res.request.res.responseUrl
        const final = res.request?.res?.responseUrl || res.request?.responseURL || url;
        return { html: typeof res.data === 'string' ? res.data : '', finalUrl: final };
    } catch (e) {
        return { html: '', finalUrl: url };
    }
}

async function getVideoBuffer(pageUrl) {
    const { html, finalUrl } = await resolveUrl(pageUrl);
    let text = html;

    // If short link returned almost nothing, fetch finalUrl again
    if (!text || text.length < 1000) {
        const r = await axios.get(finalUrl, { headers: HEADERS, timeout: 25000, maxRedirects: 10 });
        text = typeof r.data === 'string' ? r.data : '';
    }

    const urls = [];
    const push = (u) => {
        if (!u) return;
        u = u.replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/\\/g, '');
        if (u.startsWith('//')) u = 'https:' + u;
        if (!/^https?:\/\//i.test(u)) return;
        if (!urls.includes(u)) urls.push(u);
    };

    let m;
    // CapCut puts video in JSON: "video_url":"...mp4" / "cover_url" / "play_url"
    const re1 = /"(?:video_url|play_url|videoUrl|playUrl|download_url)"\s*:\s*"([^"]+\.mp4[^"]*)"/gi;
    while ((m = re1.exec(text)) !== null) push(m[1]);

    // <video><source src="...">
    const re2 = /<source[^>]+src=["']([^"']+\.mp4[^"']*)["']/gi;
    while ((m = re2.exec(text)) !== null) push(m[1]);

    // __NEXT_DATA__ often has it
    const re3 = /https?:\/\/[^"'\s<>\\]+\.mp4[^"'\s<>\\]*/g;
    while ((m = re3.exec(text)) !== null) push(m[0]);

    if (!urls.length) throw new Error('No video URL found. Link may be invalid / expired, or CapCut blocked this IP.');

    // Prefer no-watermark / highest quality - CapCut usually has multiple, try last first
    let lastErr;
    for (const videoUrl of urls.reverse()) {
        try {
            const res = await axios.get(videoUrl, {
                responseType: 'arraybuffer',
                timeout: 120000,
                maxRedirects: 10,
                headers: { ...HEADERS, Referer: finalUrl },
                maxContentLength: MAX_VIDEO_BYTES,
                maxBodyLength: MAX_VIDEO_BYTES,
            });
            const buf = Buffer.from(res.data);
            if (buf.length < 50 * 1024) continue;
            const $ = cheerio.load(text);
            const title = cleanTitle($('title').text().split('|')[0].split('-')[0] || $('meta[property="og:title"]').attr('content'));
            // Also try cover image
            const cover = $('meta[property="og:image"]').attr('content') || '';
            return { buffer: buf, title, cover };
        } catch (e) { lastErr = e; continue; }
    }
    throw lastErr || new Error('Failed to download video file.');
}

export default {
    command: 'capcut',
    aliases: ['cc', 'capcutdl', 'ccdl'],
    description: 'Download CapCut template video (no watermark)',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'capcut <link>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const input = args.join(' ').trim();

        if (!input) {
            return ctx.reply(`*CapCut Downloader*\n\nUsage:\n\`${prefix}capcut https://www.capcut.com/t/xxxx\`\n\`${prefix}capcut https://www.capcut.com/template-detail/xxxx\``);
        }

        if (!/^https?:\/\//i.test(input) || !input.toLowerCase().includes('capcut')) {
            return ctx.reply(`Send a CapCut link.\n\nExample:\n\`${prefix}capcut https://www.capcut.com/t/Zsxxxxxx/\``);
        }

        await ctx.reply('🔍 Scraping CapCut video...');
        try {
            const { buffer, title, cover } = await getVideoBuffer(input);
            const fileName = `${title}.mp4`;
            const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qx-cc-'));
            try {
                fs.writeFileSync(path.join(tmp, fileName), buffer);
                await sock.sendMessage(m.key.remoteJid, {
                    video: buffer,
                    mimetype: 'video/mp4',
                    fileName,
                    caption: `*${title}*\n🔗 ${input}`
                }, { quoted: m });
            } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
            await ctx.react('✅');
            return;
        } catch (e) {
            console.error('[capcut]', e.message);
            await ctx.react('❌');
            return ctx.reply(`🚫 *CAPCUT ERROR*\n\n${e.message}\n\nTip: Use the full link from Share > Copy Link, not a screenshot. If it still fails, CapCut is blocking your panel IP.`);
        }
    }
};