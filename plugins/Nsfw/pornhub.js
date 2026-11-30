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
    'Referer': 'https://www.pornhub.com/',
    'Cookie': 'age_verified=1; hasVisited=1'
};

function cleanTitle(t) {
    return String(t || 'pornhub')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
        .replace(/[^a-z0-9 _-]/gi, '')
        .trim().slice(0, 80) || 'pornhub';
}

// 1. SEARCH - scrape search page
async function searchPornhub(query) {
    const url = `https://www.pornhub.com/video/search?search=${encodeURIComponent(query)}`;
    const { data: html } = await axios.get(url, { headers: HEADERS, timeout: 20000, maxRedirects: 10 });
    const $ = cheerio.load(html);
    const results = [];

    $('li.pcVideoListItem, div.videoCard').each((_, el) => {
        if (results.length >= 10) return;
        const a = $(el).find('a[href*="/view_video.php"]').first();
        const href = a.attr('href');
        const title = a.attr('title') || a.find('span.title').text().trim() || $(el).find('.title').text().trim();
        const duration = $(el).find('.duration').text().trim();
        if (href && title) {
            results.push({
                title: title.trim(),
                duration,
                url: href.startsWith('http') ? href : `https://www.pornhub.com${href}`
            });
        }
    });
    return results;
}

// 2. DOWNLOAD - extract direct mp4 from page
async function getVideoBuffer(pageUrl) {
    const { data: html } = await axios.get(pageUrl, { headers: HEADERS, timeout: 25000, maxRedirects: 10 });
    const text = typeof html === 'string' ? html : '';

    // Pornhub puts it in: "mediaDefinitions": [{"format":"mp4","videoUrl":"...","quality":"720"}, ...]
    const urls = [];
    const re = /"videoUrl"\s*:\s*"([^"]+\.mp4[^"]*)"/g;
    let m;
    while ((m = re.exec(text)) !== null) {
        let u = m[1].replace(/\\\//g, '/').replace(/\\u0026/g, '&');
        if (!urls.includes(u)) urls.push(u);
    }

    // Fallback: any .mp4 in page
    if (!urls.length) {
        const re2 = /https?:\/\/[^"'\s<>]+\.mp4[^"'\s<>]*/g;
        let m2;
        while ((m2 = re2.exec(text)) !== null) {
            if (!urls.includes(m2[0])) urls.push(m2[0]);
        }
    }

    if (!urls.length) throw new Error('No video URL found. Page may be blocked (403) or requires login.');

    // Try from highest to lowest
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
            return { buffer: buf, title: cleanTitle(cheerio.load(text)('title').text().split('-')[0]) };
        } catch (e) { lastErr = e; continue; }
    }
    throw lastErr || new Error('Failed to download video file.');
}

export default {
    command: 'pornhub',
    aliases: ['ph', 'phdl'],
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

        // If it's a link -> download directly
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
                return ctx.reply(`🚫 *PORNHUB ERROR*\n\n${e.message}\n\nIf 403, your panel IP is blocked. Try on different host / proxy.`);
            }
        }

        // Else -> treat as search query
        await ctx.reply(`🔍 Searching Pornhub for *${input}*...`);
        try {
            const results = await searchPornhub(input);
            if (!results.length) return ctx.reply('No results found. Try another query.');

            let msg = `*Pornhub Search:* ${input}\n\n`;
            results.forEach((r, i) => {
                msg += `*${i + 1}.* ${r.title} [${r.duration}]\n🔗 ${r.url}\n\n`;
            });
            msg += `Reply with \`${prefix}pornhub <link>\` to download.`;
            return ctx.reply(msg);
        } catch (e) {
            console.error('[pornhub search]', e.message);
            return ctx.reply(`🚫 Search failed: ${e.message}`);
        }
    }
};