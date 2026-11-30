import fs from 'fs';
import os from 'os';
import path from 'path';
import axios from 'axios';
import * as cheerio from 'cheerio';
import pkg from 'yt-dlp-wrap';
const YTDlpWrap = pkg.default || pkg.YTDlpWrap || pkg;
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

// Get yt-dlp binary - auto-download if missing
async function getYtDlp() {
    const localPath = path.join(process.cwd(), 'yt-dlp');
    const localExe = process.platform === 'win32' ? localPath + '.exe' : localPath;

    // 1. If we already downloaded it before, use it
    if (fs.existsSync(localExe)) {
        return new YTDlpWrap(localExe);
    }

    // 2. Try system yt-dlp
    const sys = new YTDlpWrap();
    try {
        await sys.getVersion();
        return sys;
    } catch (_) {}

    // 3. Download from Github automatically
    console.log('[pornhub] yt-dlp not found, downloading...');
    await YTDlpWrap.downloadFromGithub(localExe);
    console.log('[pornhub] yt-dlp downloaded to', localExe);
    return new YTDlpWrap(localExe);
}

// 2. DOWNLOAD - via yt-dlp-wrap
async function downloadWithYtDlp(pageUrl) {
    const ytDlpWrap = await getYtDlp();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qx-ph-'));
    const outTemplate = path.join(tmp, '%(title)s.%(ext)s');

    console.log('[pornhub yt-dlp-wrap] downloading:', pageUrl);

    const formats = [
        'best[height<=480][ext=mp4][filesize<95M]/best[height<=480][filesize<95M]',
        'best[height<=720][ext=mp4][filesize<95M]/best[height<=720][filesize<95M]',
        'best[ext=mp4][filesize<95M]/best[filesize<95M]',
    ];

    let lastErr;
    for (const format of formats) {
        try {
            console.log('[pornhub yt-dlp-wrap] trying format:', format);

            await ytDlpWrap.execPromise([
                pageUrl,
                '-f', format,
                '--merge-output-format', 'mp4',
                '--no-playlist',
                '--quiet',
                '--no-warnings',
                '--user-agent', HEADERS['User-Agent'],
                '--add-header', 'Referer: https://www.pornhub.com/',
                '--add-header', 'Cookie: age_verified=1',
                '--retries', '3',
                '--socket-timeout', '120',
                '-o', outTemplate,
            ]);

            const files = fs.readdirSync(tmp).filter(f => f.endsWith('.mp4') || f.endsWith('.mkv') || f.endsWith('.webm'));
            if (!files.length) { lastErr = new Error('yt-dlp finished but no file found'); continue; }

            const filePath = path.join(tmp, files[0]);
            const stat = fs.statSync(filePath);
            console.log('[pornhub yt-dlp-wrap] got file:', files[0], (stat.size / 1024 / 1024).toFixed(1) + 'MB');

            if (stat.size > MAX_VIDEO_BYTES) {
                fs.rmSync(filePath, { force: true });
                lastErr = new Error('Video is over 95MB - WhatsApp cannot send it. Try a shorter video.');
                continue;
            }
            if (stat.size < 100 * 1024) {
                fs.rmSync(filePath, { force: true });
                continue;
            }

            const buffer = fs.readFileSync(filePath);
            const title = cleanTitle(path.parse(files[0]).name);
            fs.rmSync(tmp, { recursive: true, force: true });
            return { buffer, title };
        } catch (e) {
            console.log('[pornhub yt-dlp-wrap] format failed:', String(e?.message || e).slice(0, 300));
            lastErr = e;
            try {
                for (const f of fs.readdirSync(tmp)) {
                    if (f.endsWith('.part') || f.endsWith('.tmp')) fs.rmSync(path.join(tmp, f), { force: true });
                }
            } catch (_) {}
        }
    }

    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
    throw lastErr || new Error('yt-dlp failed to download video.');
}

export default {
    command: 'pornhub',
    aliases: ['ph', 'phdl', 'porn'],
    description: 'Search / download Pornhub video',
    category: 'NSFW',
    ownerOnly: false,
    usage: 'pornhub <link> | pornhub <search query>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const input = args.join(' ').trim();

        if (!input) {
            return ctx.reply(`*Pornhub*\n\nUsage:\n\`${prefix}pornhub <link>\` - download\n\`${prefix}pornhub <query>\` - search top 10`);
        }

        if (/^https?:\/\//i.test(input) && input.toLowerCase().includes('pornhub')) {
            await ctx.reply('🔍 Downloading via yt-dlp... (this can take 20-60s)');
            try {
                const { buffer, title } = await downloadWithYtDlp(input);
                const fileName = `${title}.mp4`;
                await sock.sendMessage(m.key.remoteJid, {
                    video: buffer,
                    mimetype: 'video/mp4',
                    fileName,
                    caption: `*${title}*\n🔗 ${input}`
                }, { quoted: m });
                await ctx.react('✅');
                return;
            } catch (e) {
                console.error('[pornhub]', e.message);
                await ctx.react('❌');
                return ctx.reply(`🚫 *PORNHUB ERROR*\n\n${e.message}`);
            }
        }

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