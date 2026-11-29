import fs from 'fs';
import os from 'os';
import path from 'path';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { getPrefix } from '../../lib/config.js';

const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 120_000;

const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function safeFileName(value) {
    return String(value || 'snapchat')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
        .replace(/[^a-z0-9 _-]/gi, '')
        .trim()
        .slice(0, 80) || 'snapchat';
}

function assertVideoBuffer(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 20 * 1024) {
        throw new Error('Downloaded video is incomplete or too small.');
    }
    if (buffer.length > MAX_VIDEO_BYTES) {
        throw new Error('Downloaded video is too large for WhatsApp.');
    }
}

async function downloadDirectVideo(url) {
    const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: DOWNLOAD_TIMEOUT_MS,
        maxRedirects: 10,
        headers: {
            'User-Agent': DESKTOP_UA,
            Accept: 'video/mp4, video/*, */*',
            Referer: 'https://www.snapchat.com/'
        },
        maxContentLength: MAX_VIDEO_BYTES,
        maxBodyLength: MAX_VIDEO_BYTES,
    });
    const contentType = String(response.headers['content-type'] || '').toLowerCase();
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
        throw new Error('Download link returned an error page.');
    }
    const buffer = Buffer.from(response.data);
    assertVideoBuffer(buffer);
    return buffer;
}

function cleanUrl(u) {
    try {
        return decodeURIComponent(String(u).replace(/\\u0026/g, '&').replace(/\\/g, ''));
    } catch { return String(u); }
}

function extractVideoUrls(html) {
    const found = [];
    const push = (u) => {
        if (!u || typeof u !== 'string') return;
        u = cleanUrl(u.trim());
        if (!/^https?:\/\//i.test(u)) return;
        // Snapchat CDN video files
        if (!/\.(mp4|mov|webm)/i.test(u) && !u.includes('snapcdn') && !u.includes('storage.googleapis') && !u.includes('sc-cdn')) return;
        if (!found.includes(u)) found.push(u);
    };

    const $ = cheerio.load(html);

    // 1. Meta tags - most reliable
    push($('meta[property="og:video"]').attr('content'));
    push($('meta[property="og:video:url"]').attr('content'));
    push($('meta[property="og:video:secure_url"]').attr('content'));
    push($('meta[name="twitter:player"]').attr('content'));

    // 2. <video> / <source> tags
    $('video source, video').each((_, el) => {
        push($(el).attr('src'));
        push($(el).attr('data-src'));
    });

    // 3. __NEXT_DATA__ / JSON blobs - Snapchat is Next.js
    const nextData = $('#__NEXT_DATA__').text();
    if (nextData) {
        const re = /https?:\\?\/\\?\/[^"'\s\\]+\.(mp4|mov|webm)[^"'\s\\]*/gi;
        let m;
        while ((m = re.exec(nextData)) !== null) push(m[0]);
        // Also snapcdn URLs without extension in JSON
        const re2 = /https?:\\?\/\\?\/[^"'\s\\]*snapcdn[^"'\s\\]*/gi;
        while ((m = re2.exec(nextData)) !== null) push(m[0]);
    }

    // 4. Raw HTML scan - last resort
    const re3 = /https?:\/\/[^"'\s<>]+\.(mp4|mov|webm)[^"'\s<>]*/gi;
    let m3;
    while ((m3 = re3.exec(html)) !== null) push(m3[0]);

    return found;
}

async function fetchPage(url, userAgent) {
    const { data: html } = await axios.get(url, {
        headers: {
            'User-Agent': userAgent,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Referer': 'https://www.snapchat.com/',
            'Sec-Fetch-Mode': 'navigate',
        },
        timeout: 20000,
        maxRedirects: 10,
    });
    return typeof html === 'string' ? html : '';
}

async function getVideoBuffer(snapUrl) {
    // Try different URL forms - Spotlight, story, embed
    const variants = [snapUrl];
    // story.snapchat.com -> www.snapchat.com
    if (snapUrl.includes('story.snapchat.com')) {
        variants.push(snapUrl.replace('story.snapchat.com', 'www.snapchat.com'));
    }
    // Try embed form
    if (snapUrl.includes('/spotlight/')) {
        variants.push(snapUrl.replace('/spotlight/', '/embed/'));
    }

    const userAgents = [MOBILE_UA, DESKTOP_UA];
    const tried = new Set();
    let lastError = null;

    for (const variant of variants) {
        for (const ua of userAgents) {
            try {
                const html = await fetchPage(variant, ua);
                if (!html || html.length < 1000) continue;

                const urls = extractVideoUrls(html);
                for (const videoUrl of urls) {
                    if (tried.has(videoUrl)) continue;
                    tried.add(videoUrl);
                    try {
                        const buffer = await downloadDirectVideo(videoUrl);
                        return buffer;
                    } catch (e) {
                        lastError = e;
                        continue; // try next video URL
                    }
                }
            } catch (e) {
                lastError = e;
                continue;
            }
        }
    }

    throw lastError || new Error('No video found in Snapchat page. Link may be private or expired.');
}

export default {
    command: 'snapchat',
    aliases: ['snap', 'snapdl', 'snapvideo'],
    description: 'Download Snapchat video from link (scrape only) and send MP4',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'snapchat <snapchat link>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const url = args.join(' ').trim();

        if (!url) {
            return ctx.reply(`👻 *Snapchat*\n\nUsage: \`${prefix}snapchat <link>\`\nExample: \`${prefix}snapchat https://www.snapchat.com/spotlight/...\``);
        }

        if (!/^https?:\/\//i.test(url) || !url.toLowerCase().includes('snapchat')) {
            return ctx.reply('📝 Please send a valid Snapchat link.');
        }

        await ctx.reply(`🔍 Scraping Snapchat video...`);
        await ctx.react('🔍');

        try {
            const video = await getVideoBuffer(url);
            const title = safeFileName('snapchat-video');
            const fileName = `${title}.mp4`;
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qx-snap-'));
            const filePath = path.join(tempDir, fileName);

            try {
                fs.writeFileSync(filePath, video, { mode: 0o600 });

                await sock.sendMessage(m.key.remoteJid, {
                    video,
                    mimetype: 'video/mp4',
                    fileName,
                    caption: `👻 *Snapchat Video*\n🔗 ${url}`,
                }, { quoted: m });
            } finally {
                fs.rmSync(tempDir, { recursive: true, force: true });
            }

            await ctx.react('✅');
        } catch (error) {
            console.error('[snapchat]', error.message);
            await ctx.react('❌');
            return ctx.reply(`🚫 *SNAPCHAT ERROR*\n\n${error.message}`);
        }
    }
};