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

    $('.thumb-block').each((_, el) => {
        if (results.length >= 10) return;
        const a = $(el).find('a[href*="/video-"]').first();
        const href = a.attr('href');
        const title = a.attr('title') || a.find('span').text().trim() || $(el).find('.thumb-under a').text().trim();
        const duration = $(el).find('.duration').text().trim();
        if (href && title) {
            results.push({
                title: title.trim(),
                duration,
                url: href.startsWith('http') ? href : `https://www.xnxx.com${href}`
            });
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
        u = u.replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/\\/g, '');
        if (u.startsWith('//')) u = 'https:' + u;
        if (!/^https?:\/\//i.test(u)) return;
        if (!urls.includes(u)) urls.push(u);
    };

    // XNXX player: html5player.setVideoUrlLow('...'), setVideoUrlHigh('...')
    let m;
    const reLowHigh = /setVideoUrl(?:Low|High|Hd)?\s*\(\s*['"]([^'"]+)['"]/g;
    while ((m = reLowHigh.exec(text)) !== null) push(m[1]);

    // Also: "videoUrl":"...mp4" / "video_url":"..."
    const re2 = /"video_?url"\s*:\s*"([^"]+\.mp4[^"]*)"/gi;
    while ((m = re2.exec(text)) !== null) push(m[1]);

    // Fallback: any .mp4 in page
    if (!urls.length) {
        const re3 = /https?:\/\/[^"'\s<>]+\.mp4[^"'\s<>]*/g;
        while ((m = re3.exec(text)) !== null) push(m[0]);
    }

    if (!urls.length) throw new Error('No video URL found. XNXX blocked this IP (403) or video is removed.');

    let lastErr;
    // Try high quality first (last in list usually = high), then low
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
    command: 'xnxx',
    aliases: ['xnxxdl', 'xnx'],
    description: 'Search / download XNXX video (scrape)',
    category: 'NSFW',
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
                return ctx.reply(`🚫 *XNXX ERROR*\n\n${e.message}\n\nThis is the 403 issue you had before - XNXX blocks most datacenter IPs. If it 403s, try a different host / proxy.`);
            }
        }

        // Else -> search
        await ctx.reply(`🔍 Searching XNXX for *${input}*...`);
        try {
            const results = await searchXnxx(input);
            if (!results.length) return ctx.reply('No results found. Try another query.');

            let msg = `*XNXX Search:* ${input}\n\n`;
            results.forEach((r, i) => {
                msg += `*${i + 1}.* ${r.title} [${r.duration}]\n🔗 ${r.url}\n\n`;
            });
            msg += `Reply with \`${prefix}xnxx <link>\` to download.`;
            return ctx.reply(msg);
        } catch (e) {
            console.error('[xnxx search]', e.message);
            return ctx.reply(`🚫 Search failed: ${e.message}`);
        }
    }
};