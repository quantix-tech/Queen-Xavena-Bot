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
    'Referer': 'https://www.xnxx.com/',
    'Cookie': 'age_verified=1; hasVisited=1'
};

function cleanTitle(t) {
    return String(t || 'xnxx')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
        .replace(/[^a-z0-9 _-]/gi, '')
        .trim().slice(0, 80) || 'xnxx';
}

// 1. SEARCH
async function searchXnxx(query) {
    const url = `https://www.xnxx.com/search/${encodeURIComponent(query)}`;
    const { data: html } = await axios.get(url, { headers: HEADERS, timeout: 20000, maxRedirects: 10 });
    const $ = cheerio.load(html);
    const results = [];

    $('div.mozaique a, a[href*="/video-"]').each((_, el) => {
        if (results.length >= 10) return;
        const a = $(el);
        const href = a.attr('href');
        if (!href || !href.includes('/video-')) return;
        if (href.includes('/search') || href.includes('/tags')) return;

        const title = a.attr('title') || a.find('.thumb-under p').text().trim() || a.text().trim();
        const duration = a.closest('div').find('.thumb-under .metadata, .duration').text().trim();
        if (href && title && title.length > 3) {
            const full = href.startsWith('http') ? href : `https://www.xnxx.com${href}`;
            if (!results.some(r => r.url === full)) {
                results.push({ title: title.trim().slice(0, 80), duration, url: full });
            }
        }
    });

    if (!results.length) {
        const seen = new Set();
        $('a[href*="/video-"]').each((_, el) => {
            if (results.length >= 10) return;
            const href = $(el).attr('href') || '';
            const title = $(el).attr('title') || $(el).text().trim();
            if (title && title.length > 5 && !seen.has(href)) {
                seen.add(href);
                results.push({ title: title.slice(0, 80), duration: '', url: href.startsWith('http') ? href : `https://www.xnxx.com${href}` });
            }
        });
    }
    return results;
}

// 2. DOWNLOAD - LOW FIRST + SIZE CHECK
async function getVideoBuffer(pageUrl) {
    const { data: html } = await axios.get(pageUrl, { headers: HEADERS, timeout: 25000, maxRedirects: 10 });
    const text = typeof html === 'string' ? html : '';

    let lowUrl = '', highUrl = '';
    let m;

    // XNXX player: setVideoUrlLow('...'), setVideoUrlHigh('...')
    const reLow = /setVideoUrlLow\s*\(\s*['"]([^'"]+)['"]/g;
    while ((m = reLow.exec(text)) !== null) lowUrl = m[1];
    const reHigh = /setVideoUrlHigh\s*\(\s*['"]([^'"]+)['"]/g;
    while ((m = reHigh.exec(text)) !== null) highUrl = m[1];

    const clean = (u) => {
        if (!u) return '';
        u = u.replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/\\/g, '');
        if (u.startsWith('//')) u = 'https:' + u;
        return u;
    };
    lowUrl = clean(lowUrl);
    highUrl = clean(highUrl);

    // LOW first (30-60MB), then HIGH only if low fails
    const urls = [lowUrl, highUrl].filter(Boolean);

    // Fallback: any .mp4 in page
    if (!urls.length) {
        const re3 = /https?:\/\/[^"'\s<>]+\.mp4[^"'\s<>]*/g;
        while ((m = re3.exec(text)) !== null) {
            const u = clean(m[0]);
            if (u && !urls.includes(u)) urls.push(u);
        }
    }

    // Fallback: <source> tags
    if (!urls.length) {
        const re4 = /<source[^>]+src=["']([^"']+\.mp4[^"']*)["']/gi;
        while ((m = re4.exec(text)) !== null) {
            const u = clean(m[1]);
            if (u && !urls.includes(u)) urls.push(u);
        }
    }

    if (!urls.length) throw new Error('No video URL found. Page may be blocked (403 / Cloudflare) or requires login.');

    let lastErr;
    for (const videoUrl of urls) {
        try {
            // Check size BEFORE downloading - skip if > 95MB
            try {
                const head = await axios.head(videoUrl, {
                    timeout: 10000,
                    headers: { ...HEADERS, Referer: pageUrl },
                    maxRedirects: 10,
                });
                const size = parseInt(head.headers['content-length'] || '0', 10);
                if (size > MAX_VIDEO_BYTES) {
                    console.log(`[xnxx] skipping ${(size / 1024 / 1024).toFixed(1)}MB - too big`);
                    continue;
                }
            } catch (_) { /* HEAD failed, just try download */ }

            const res = await axios.get(videoUrl, {
                responseType: 'arraybuffer',
                timeout: 120000,
                maxRedirects: 10,
                headers: { ...HEADERS, Referer: pageUrl },
                maxContentLength: MAX_VIDEO_BYTES,
                maxBodyLength: MAX_VIDEO_BYTES,
            });
            const buf = Buffer.from(res.data);
            if (buf.length < 100 * 1024) continue;
            const $ = cheerio.load(text);
            const title = cleanTitle($('title').text().split('-')[0].split('|')[0]);
            return { buffer: buf, title };
        } catch (e) {
            if (e.message.includes('maxContentLength') || e.code === 'ERR_BAD_RESPONSE') {
                console.log('[xnxx] file too big, trying lower quality...');
                lastErr = new Error('Video is over 95MB - WhatsApp cannot send it. Try a shorter video.');
                continue;
            }
            lastErr = e; continue;
        }
    }
    throw lastErr || new Error('Failed to download video file.');
}

export default {
    command: 'xnxx',
    aliases: ['xnx', 'xnxxdl'],
    description: 'Search / download XNXX video (scrape)',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'xnxx <link> | xnxx <search query>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const input = args.join(' ').trim();

        if (!input) {
            return ctx.reply(`*XNXX*\n\nUsage:\n\`${prefix}xnxx <link>\` - download\n\`${prefix}xnxx <query>\` - search top 10`);
        }

        // Link -> download
        if (/^https?:\/\//i.test(input) && input.toLowerCase().includes('xnxx')) {
            await ctx.reply('🔍 Scraping XNXX video...');
            try {
                const { buffer, title } = await getVideoBuffer(input);
                const fileName = `${title}.mp4`;
                const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qx-xnxx-'));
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
                console.error('[xnxx]', e.message);
                await ctx.react('❌');
                return ctx.reply(`🚫 *XNXX ERROR*\n\n${e.message}`);
            }
        }

        // Else -> search
        await ctx.reply(`🔍 Searching XNXX for *${input}*...`);
        try {
            const results = await searchXnxx(input);
            if (!results.length) return ctx.reply('No results found. Try another query.');

            let msg = `*XNXX Search:* ${input}\n\n`;
            results.forEach((r, i) => {
                msg += `*${i + 1}.* ${r.title} ${r.duration ? `[${r.duration}]` : ''}\n🔗 ${r.url}\n\n`;
            });
            msg += `Reply with \`${prefix}xnxx <link>\` to download.`;
            return ctx.reply(msg);
        } catch (e) {
            console.error('[xnxx search]', e.message);
            return ctx.reply(`🚫 Search failed: ${e.message}`);
        }
    }
};