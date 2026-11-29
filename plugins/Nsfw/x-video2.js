import fs from 'fs';
import os from 'os';
import path from 'path';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { getPrefix } from '../../lib/config.js';

const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function safeFileName(value) {
    return String(value || 'video')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
        .replace(/[^a-z0-9 _-]/gi, '')
        .trim()
        .slice(0, 80) || 'video';
}

function assertVideoBuffer(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 20 * 1024) {
        throw new Error('Downloaded video is incomplete or too small.');
    }
    if (buffer.length > MAX_VIDEO_BYTES) {
        throw new Error('Downloaded video is too large for WhatsApp.');
    }
}

async function searchXnxx(query) {
    const url = `https://www.xnxx.com/search/${encodeURIComponent(query)}`;
    const { data: html } = await axios.get(url, {
        headers: {
            'User-Agent': USER_AGENT,
            'Accept-Language': 'en-US,en;q=0.9',
            'Referer': 'https://www.xnxx.com/'
        },
        timeout: 20000
    });

    const $ = cheerio.load(html);
    const results = [];

    $('.thumb-block').each((_, el) => {
        const a = $(el).find('a').first();
        const img = $(el).find('img').first();
        let link = a.attr('href') || '';
        if (!link) return;
        if (link.startsWith('/')) link = 'https://www.xnxx.com' + link;

        results.push({
            title: (a.attr('title') || img.attr('alt') || 'No title').trim(),
            video_link: link,
            thumbnail: img.attr('data-src') || img.attr('src') || '',
            duration: $(el).find('.duration').text().trim() || '',
            views: $(el).find('.metadata .right').text().trim() || ''
        });
    });

    return results.slice(0, 8);
}

async function getMp4(videoUrl) {
    const { data: html } = await axios.get(videoUrl, {
        headers: {
            'User-Agent': USER_AGENT,
            'Accept-Language': 'en-US,en;q=0.9',
            'Referer': 'https://www.xnxx.com/'
        },
        timeout: 20000
    });

    const high = html.match(/setVideoUrlHigh\(['"]([^'"]+)['"]\)/);
    const normal = html.match(/setVideoUrl\(['"]([^'"]+)['"]\)/);
    const low = html.match(/setVideoUrlLow\(['"]([^'"]+)['"]\)/);
    const og = html.match(/property=["']og:video["']\s+content=["']([^"']+)["']/);

    return (high?.[1] || normal?.[1] || low?.[1] || og?.[1] || '').replace(/\\/g, '');
}

async function downloadDirectVideo(url) {
    const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: DOWNLOAD_TIMEOUT_MS,
        maxRedirects: 10,
        headers: {
            'User-Agent': USER_AGENT,
            Accept: 'video/mp4, video/*, */*',
            Referer: 'https://www.xnxx.com/'
        },
        maxContentLength: MAX_VIDEO_BYTES,
        maxBodyLength: MAX_VIDEO_BYTES,
    });
    const contentType = String(response.headers['content-type'] || '').toLowerCase();
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
        throw new Error('Download link returned an error response.');
    }
    const buffer = Buffer.from(response.data);
    assertVideoBuffer(buffer);
    return buffer;
}

async function fetchThumbnail(url) {
    if (!/^https?:\/\//i.test(String(url || ''))) return null;
    try {
        const response = await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 15_000,
            maxContentLength: 5 * 1024 * 1024,
            headers: { 'User-Agent': USER_AGENT, Accept: 'image/*' },
        });
        const contentType = String(response.headers['content-type'] || '').toLowerCase();
        if (!contentType.includes('image/')) return null;
        return Buffer.from(response.data);
    } catch (_) {
        return null;
    }
}

async function sendPreview(sock, m, video) {
    const title = video.title || 'XNXX video';
    const caption = [
        `🎬 *${title}*`,
        video.duration ? `⏱️ ${video.duration}` : '',
        video.views ? `👁️ ${video.views}` : '',
        '',
        '_Preparing your video..._',
    ].filter(Boolean).join('\n');
    const thumbnail = await fetchThumbnail(video.thumbnail);
    if (thumbnail) {
        await sock.sendMessage(m.key.remoteJid, { image: thumbnail, caption }, { quoted: m });
    } else {
        await sock.sendMessage(m.key.remoteJid, { text: caption }, { quoted: m });
    }
}

export default {
    command: 'xvideos2',
    aliases: ['xnxx2', 'xv2'],
    description: 'Search XNXX by scraping, show preview, and send MP4 video (no API key)',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'xvideos2 <search>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const query = args.join(' ').trim();

        if (!query) {
            return ctx.reply(`🎬 *XVideos2*\n\nUsage: \`${prefix}xvideos2 <search>\`\nExample: \`${prefix}xvideos2 step mom\``);
        }

        if (query.length > 100) {
            return ctx.reply('📝 Search too long! Maximum 100 characters.');
        }

        await ctx.reply(`🔍 Searching XNXX for: *${query}*...`);
        await ctx.react('🔍');

        try {
            const results = await searchXnxx(query);
            if (!results.length) {
                return ctx.reply('❌ No results found.');
            }

            const video = results[0];
            await sendPreview(sock, m, video);

            let lastError;
            let sent = false;

            // Try first 3 results
            for (const candidate of results.slice(0, 3)) {
                try {
                    const mp4 = await getMp4(candidate.video_link);
                    if (!mp4) throw new Error('No MP4 link found on video page.');

                    const buffer = await downloadDirectVideo(mp4);
                    const title = safeFileName(candidate.title);
                    const fileName = `${title}.mp4`;
                    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qx-xv2-'));
                    const filePath = path.join(tempDir, fileName);

                    try {
                        fs.writeFileSync(filePath, buffer, { mode: 0o600 });

                        await sock.sendMessage(m.key.remoteJid, {
                            video: buffer,
                            mimetype: 'video/mp4',
                            fileName,
                            caption: `🎬 ${candidate.title}\n⏱️ ${candidate.duration} | 👁️ ${candidate.views}\n🔗 ${candidate.video_link}`,
                        }, { quoted: m });
                    } finally {
                        fs.rmSync(tempDir, { recursive: true, force: true });
                    }

                    sent = true;
                    break;
                } catch (error) {
                    lastError = error;
                    console.warn(`[xvideos2] ${candidate.video_link} failed:`, error.message);
                }
            }

            if (!sent) {
                const list = results.slice(0, 5).map((v, i) => `*${i + 1}.* ${v.title}\n${v.video_link}`).join('\n\n');
                await ctx.reply(`⚠️ Couldn't download directly (site blocked / too big).\n\nOpen here:\n\n${list}`);
            }

            await ctx.react('✅');
        } catch (error) {
            console.error('[xvideos2]', error.message);
            await ctx.react('❌');
            return ctx.reply(`🚫 *XVIDEOS2 ERROR*\n\n${error.message}`);
        }
    }
};