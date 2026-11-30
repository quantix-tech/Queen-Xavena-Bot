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
    'Referer': 'https://www.youporn.com/',
    'Cookie': 'age_verified=1; hasVisited=1'
};

function cleanTitle(t) {
    return String(t || 'youporn')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
        .replace(/[^a-z0-9 _-]/gi, '')
        .trim().slice(0, 80) || 'youporn';
}

// 1. SEARCH
async function searchYouporn(query) {
    const url = `https://www.youporn.com/search/?query=${encodeURIComponent(query)}`;
    const { data: html } = await axios.get(url, { headers: HEADERS, timeout: 20000, maxRedirects: 10 });
    const $ = cheerio.load(html);
    const results = [];

    $('a[href*="/watch/"]').each((_, el) => {
        if (results.length >= 10) return;
        const a = $(el);
        const href = a.attr('href');
        if (!href) return;
        if (href.includes('/search') || href.includes('/categories')) return;

        const title = a.attr('title') || a.find('.video-title, .title').text().trim() || a.text().trim();
        const duration = a.find('.video-duration, .duration').text().trim() || a.closest('div').find('.duration').text().trim();
        if (href && title && title.length > 3) {
            const full = href.startsWith('http') ? href : `https://www.youporn.com${href}`;
            if (!results.some(r => r.url === full)) {
                results.push({ title: title.trim().slice(0, 80), duration, url: full });
            }
        }
    });
    return results;
}

// 2. DOWNLOAD
async function getVideoBuffer(pageUrl) {
    const { data: html } = await axios.get(pageUrl, { headers: HEADERS, timeout: 25000, maxRedirects: 10 });
    const text = typeof html === 'string' ? html : '';

    const urls = [];
    const push = (u) => {
        if (!u) return;
        u = u.replace(/\\\//g, '/').replace(/\\u0026/g, '&');
        if (u.startsWith('//')) u = 'https:' + u;
        if (!/^https?:\/\//i.test(u)) return;
        if (!urls.includes(u)) urls.push(u);
    };

    let m;
    // YouPorn uses same player as Pornhub/Redtube: "videoUrl":"...mp4"
    const re1 = /"videoUrl"\s*:\s*"([^"]+\.mp4[^"]*)"/g;
    while ((m = re1.exec(text)) !== null) push(m[1]);

    const re2 = /"source"\s*:\s*"([^"]+\.mp4[^"]*)"/g;
    while ((m = re2.exec(text)) !== null) push(m[1]);

    const re3 = /<source[^>]+src=["']([^"']+\.mp4[^"']*)["']/gi;
    while ((m = re3.exec(text)) !== null) push(m[1]);

    if (!urls.length) {
        const re4 = /https?:\/\/[^"'\s<>]+\.mp4[^"'\s<>]*/g;
        while ((m = re4.exec(text)) !== null) push(m[0]);
    }

    if (!urls.length) throw new Error('No video URL found. Page may be blocked (403) or requires login.');

    let lastErr;
    for (const videoUrl of urls.reverse()) {
        try {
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
        } catch (e) { lastErr = e; continue; }
    }
    throw lastErr || new Error('Failed to download video file.');
}

export default {
    command: 'youporn',
    aliases: ['yp', 'ypdl', 'you'],
    description: 'Search / download YouPorn video (scrape)',
    category: 'NSFW',
    ownerOnly: false,
    usage: 'youporn <link> | youporn <search query>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const input = args.join(' ').trim();

        if (!input) {
            return ctx.reply(`*YouPorn*\n\nUsage:\n\`${prefix}youporn <link>\` - download\n\`${prefix}youporn <query>\` - search top 10`);
        }

        // Link -> download
        if (/^https?:\/\//i.test(input) && input.toLowerCase().includes('youporn')) {
            await ctx.reply('🔍 Scraping YouPorn video...');
            try {
                const { buffer, title } = await getVideoBuffer(input);
                const fileName = `${title}.mp4`;
                const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qx-yp-'));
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
                console.error('[youporn]', e.message);
                await ctx.react('❌');
                return ctx.reply(`🚫 *YOUPORN ERROR*\n\n${e.message}\n\nIf 403, your panel IP is blocked. Try different host / proxy.`);
            }
        }

        // Else -> search
        await ctx.reply(`🔍 Searching YouPorn for *${input}*...`);
        try {
            const results = await searchYouporn(input);
            if (!results.length) return ctx.reply('No results found. Try another query.');

            let msg = `*YouPorn Search:* ${input}\n\n`;
            results.forEach((r, i) => {
                msg += `*${i + 1}.* ${r.title} ${r.duration ? `[${r.duration}]` : ''}\n🔗 ${r.url}\n\n`;
            });
            msg += `Reply with \`${prefix}youporn <link>\` to download.`;
            return ctx.reply(msg);
        } catch (e) {
            console.error('[youporn search]', e.message);
            return ctx.reply(`🚫 Search failed: ${e.message}`);
        }
    }
};