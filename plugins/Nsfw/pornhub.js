import fs from 'fs';
import os from 'os';
import path from 'path';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { getPrefix } from '../../lib/config.js';

const MAX_VIDEO_BYTES = 95 * 1024 * 1024;

const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': 'https://www.pornhub.com/',
    'Cookie': 'age_verified=1; hasVisited=1; accessAgeDisclaimerPH=1'
};

function cleanTitle(t) {
    return String(t || 'pornhub')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
        .replace(/[^a-z0-9 _-]/gi, '')
        .trim().slice(0, 80) || 'pornhub';
}

// 1. SEARCH
async function searchPornhub(query) {
    const url = `https://www.pornhub.com/video/search?search=${encodeURIComponent(query)}`;
    const { data: html } = await axios.get(url, { headers: HEADERS, timeout: 20000, maxRedirects: 10 });
    const $ = cheerio.load(html);
    const results = [];

    $('a[href*="/view_video.php"]').each((_, el) => {
        if (results.length >= 10) return;
        const a = $(el);
        const href = a.attr('href');
        if (!href || !href.includes('view_video.php')) return;

        const title = a.attr('title') || a.find('.title').text().trim() || a.text().trim();
        const duration = a.find('.duration').text().trim() || a.closest('li').find('.duration').text().trim();
        if (href && title && title.length > 3) {
            const full = href.startsWith('http') ? href : `https://www.pornhub.com${href}`;
            if (!results.some(r => r.url === full)) {
                results.push({ title: title.trim().slice(0, 80), duration, url: full });
            }
        }
    });
    return results;
}

// 2. DOWNLOAD - FIXED FOR NEW PORNHUB PLAYER
async function getVideoBuffer(pageUrl) {
    const { data: html } = await axios.get(pageUrl, { headers: HEADERS, timeout: 25000, maxRedirects: 10 });
    const text = typeof html === 'string' ? html : '';

    console.log('[pornhub] page length:', text.length);
    console.log('[pornhub] has mediaDefinitions:', text.includes('mediaDefinitions'));
    console.log('[pornhub] has videoUrl:', text.includes('videoUrl'));

    const urls = [];
    const push = (u, quality = 0) => {
        if (!u) return;
        u = u.replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/\\/g, '');
        if (u.startsWith('//')) u = 'https:' + u;
        if (!/^https?:\/\//i.test(u)) return;
        if (u.includes('.js') || u.includes('.css') || u.includes('.jpg') || u.includes('.png')) return;
        if (!urls.some(x => x.url === u)) urls.push({ url: u, quality });
    };

    let m;

    // 1. NEW: mediaDefinitions - [{ quality: 720, videoUrl: "...mp4" }]
    const reMedia = /"quality"\s*:\s*(\d+)[^}]{0,500}?"videoUrl"\s*:\s*"([^"]+)"/g;
    while ((m = reMedia.exec(text)) !== null) push(m[2], parseInt(m[1]));

    // 2. OLD: "videoUrl":"..."
    const re1 = /"videoUrl"\s*:\s*"([^"]+\.mp4[^"]*)"/g;
    while ((m = re1.exec(text)) !== null) push(m[1], 480);

    // 3. flashvars / player json - parse mediaDefinitions array
    const re2 = /"mediaDefinitions"\s*:\s*(\[.*?\])/s;
    const mediaMatch = text.match(re2);
    if (mediaMatch) {
        try {
            const arr = JSON.parse(mediaMatch[1]);
            for (const item of arr) {
                if (item.videoUrl) push(item.videoUrl, item.quality || 0);
            }
        } catch (_) {}
    }

    // 4. <source>
    const re3 = /<source[^>]+src=["']([^"']+\.mp4[^"']*)["']/gi;
    while ((m = re3.exec(text)) !== null) push(m[1], 0);

    // 5. Any .mp4 fallback
    if (!urls.length) {
        const re4 = /https?:\/\/[^"'\s<>\\]+\.mp4[^"'\s<>\\]*/g;
        while ((m = re4.exec(text)) !== null) push(m[0], 0);
    }

    console.log('[pornhub] found urls:', urls.map(u => `${u.quality}p - ${u.url.slice(0, 80)}`));

    if (!urls.length) {
        try { fs.writeFileSync('/tmp/pornhub-debug.html', text.slice(0, 20000)); } catch (_) {}
        throw new Error('No video URL found. Pornhub sent a block page. Check /tmp/pornhub-debug.html - if it says Access Denied / Cloudflare, your IP is blocked.');
    }

    // Sort LOW first - 240, 480, 720, 1080
    urls.sort((a, b) => a.quality - b.quality);

    let lastErr;
    for (const { url: videoUrl, quality } of urls) {
        try {
            console.log(`[pornhub] trying ${quality}p: ${videoUrl.slice(0, 100)}`);

            // Check size first - skip if > 95MB
            try {
                const head = await axios.head(videoUrl, {
                    timeout: 10000,
                    headers: { ...HEADERS, Referer: pageUrl },
                    maxRedirects: 10,
                    validateStatus: () => true,
                });
                const size = parseInt(head.headers['content-length'] || '0', 10);
                if (size > MAX_VIDEO_BYTES) {
                    console.log(`[pornhub] skipping ${(size / 1024 / 1024).toFixed(1)}MB - too big`);
                    continue;
                }
            } catch (_) {}

            const res = await axios.get(videoUrl, {
                responseType: 'arraybuffer',
                timeout: 120000,
                maxRedirects: 10,
                headers: { ...HEADERS, Referer: pageUrl },
                maxContentLength: MAX_VIDEO_BYTES,
                maxBodyLength: MAX_VIDEO_BYTES,
                validateStatus: () => true,
            });
            console.log(`[pornhub] status ${res.status}, size ${res.data?.length}, type ${res.headers['content-type']}`);

            if (res.status !== 200) { lastErr = new Error(`Video URL returned ${res.status}`); continue; }
            const buf = Buffer.from(res.data);
            if (buf.length < 100 * 1024) {
                console.log('[pornhub] too small, first 200 chars:', buf.toString().slice(0, 200));
                lastErr = new Error('Video file was too small / HTML error page');
                continue;
            }
            if (buf.toString('utf8', 0, 15).includes('<html') || buf.toString('utf8', 0, 15).includes('<!DOCTYPE')) {
                console.log('[pornhub] got HTML instead of video');
                continue;
            }
            const $ = cheerio.load(text);
            const title = cleanTitle($('title').text().split('-')[0].split('|')[0]);
            return { buffer: buf, title };
        } catch (e) {
            console.log('[pornhub] try failed:', e.message);
            if (e.message.includes('maxContentLength')) {
                lastErr = new Error('Video is over 95MB - WhatsApp cannot send it. Try a shorter video.');
                continue;
            }
            lastErr = e; continue;
        }
    }
    throw lastErr || new Error('Failed to download video file.');
}

export default {
    command: 'pornhub',
    aliases: ['ph', 'phdl', 'porn'],
    description: 'Search / download Pornhub video (scrape)',
    category: 'NSFW',
    ownerOnly: false,
    usage: 'pornhub <link> | pornhub <search query>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const input = args.join(' ').trim();

        if (!input) {
            return ctx.reply(`*Pornhub*\n\nUsage:\n\`${prefix}pornhub <link>\` - download\n\`${prefix}pornhub <query>\` - search top 10`);
        }

        // Link -> download
        if (/^https?:\/\//i.test(input) && input.toLowerCase().includes('pornhub')) {
            await ctx.reply('🔍 Scraping Pornhub video...');
            try {
                const { buffer, title } = await getVideoBuffer(input);
                const fileName = `${title}.mp4`;
                const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qx-ph-'));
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
                console.error('[pornhub]', e.message);
                await ctx.react('❌');
                return ctx.reply(`🚫 *PORNHUB ERROR*\n\n${e.message}`);
            }
        }

        // Else -> search
        await ctx.reply(`🔍 Searching Pornhub for *${input}*...`);
        try {
            const results = await searchPornhub(input);
            if (!results.length) return ctx.reply('No results found. Try another query.');

            let msg = `*Pornhub Search:* ${input}\n\n`;
            results.forEach((r, i) => {
                msg += `*${i + 1}.* ${r.title} ${r.duration ? `[${r.duration}]` : ''}\n🔗 ${r.url}\n\n`;
            });
            msg += `Reply with \`${prefix}pornhub <link>\` to download.`;
            return ctx.reply(msg);
        } catch (e) {
            console.error('[pornhub search]', e.message);
            return ctx.reply(`🚫 Search failed: ${e.message}`);
        }
    }
};