import fs from 'fs';
import os from 'os';
import path from 'path';
import axios from 'axios';
import yts from 'yt-search';
import { getPrefix } from '../../lib/config.js';

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const SUPREME_API = 'https://apissupreme.vercel.app/media/ytmp3';
const DAVID_API = 'https://apis.davidcyril.name.ng';
const PREXZY_API = 'https://prexzyapis.com';

function safeFileName(value) {
    return String(value || 'audio')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
        .replace(/[^a-z0-9 _-]/gi, '')
        .trim()
        .slice(0, 80) || 'audio';
}

function findDownloadUrl(value, depth = 0, seen = new Set()) {
    if (!value || typeof value !== 'object' || depth > 8 || seen.has(value)) return '';
    seen.add(value);
    const preferred = ['download_url', 'downloadUrl', 'audio', 'url', 'link'];
    for (const key of preferred) {
        const candidate = value[key];
        if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate)) return candidate;
    }
    for (const child of Object.values(value)) {
        const found = findDownloadUrl(child, depth + 1, seen);
        if (found) return found;
    }
    return '';
}

function assertAudioBuffer(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 20 * 1024) {
        throw new Error('Downloaded audio is incomplete or too small.');
    }
    if (buffer.length > MAX_AUDIO_BYTES) {
        throw new Error('Downloaded audio is too large for WhatsApp.');
    }
    const hasId3 = buffer.subarray(0, 3).toString() === 'ID3';
    let hasMpegFrame = false;
    for (let i = 0; i < Math.min(buffer.length - 1, 10000); i += 1) {
        if (buffer[i] === 0xff && (buffer[i + 1] & 0xe0) === 0xe0) {
            hasMpegFrame = true;
            break;
        }
    }
    if (!hasId3 && !hasMpegFrame) throw new Error('Downloaded file is not a valid MP3.');
}

async function downloadDirectAudio(url) {
    const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: DOWNLOAD_TIMEOUT_MS,
        maxRedirects: 10,
        headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'audio/mpeg, audio/*, application/octet-stream, */*',
        },
        maxContentLength: MAX_AUDIO_BYTES,
        maxBodyLength: MAX_AUDIO_BYTES,
    });
    const contentType = String(response.headers['content-type'] || '').toLowerCase();
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
        throw new Error('Download link returned an error response.');
    }
    const buffer = Buffer.from(response.data);
    assertAudioBuffer(buffer);
    return buffer;
}

async function getAudioFromSupreme(videoUrl) {
    const response = await axios.get(SUPREME_API, {
        params: { apikey: 'supreme', url: videoUrl },
        responseType: 'arraybuffer',
        timeout: DOWNLOAD_TIMEOUT_MS,
        maxRedirects: 10,
        headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'audio/mpeg, application/json, */*',
        },
    });
    const contentType = String(response.headers['content-type'] || '').toLowerCase();
    const buffer = Buffer.from(response.data);
    if (contentType.includes('audio/') || contentType.includes('application/octet-stream')) {
        assertAudioBuffer(buffer);
        return buffer;
    }
    let payload;
    try {
        payload = JSON.parse(buffer.toString('utf8'));
    } catch (_) {
        throw new Error('Supreme API returned an invalid response.');
    }
    if (payload.success === false || payload.status === false) {
        throw new Error(payload.message || payload.error || 'Supreme API download failed.');
    }
    const downloadUrl = findDownloadUrl(payload);
    if (!downloadUrl) throw new Error('Supreme API did not provide an audio download URL.');
    return downloadDirectAudio(downloadUrl);
}

async function getAudioFromProvider(baseUrl, pathname, videoUrl, label) {
    const response = await axios.get(`${baseUrl}${pathname}`, {
        params: { url: videoUrl },
        responseType: 'json',
        timeout: DOWNLOAD_TIMEOUT_MS,
        headers: { Accept: 'application/json', 'User-Agent': 'QueenXavena/1.0' },
    });
    const payload = response.data || {};
    if (response.status < 200 || response.status >= 300 || payload.success === false || payload.status === false) {
        throw new Error(`${label} returned HTTP ${response.status}`);
    }
    const downloadUrl = findDownloadUrl(payload);
    if (!downloadUrl) throw new Error(`${label} returned no audio URL.`);
    return downloadDirectAudio(downloadUrl);
}

async function getAudioBuffer(videoUrl) {
    const providers = [
        ['Supreme', () => getAudioFromSupreme(videoUrl)],
        ['David Cyril', () => getAudioFromProvider(DAVID_API, '/download/ytmp3', videoUrl, 'David Cyril')],
        ['Prexzy', () => getAudioFromProvider(PREXZY_API, '/download/ytmp3', videoUrl, 'Prexzy')],
    ];
    let lastError;
    for (const [name, provider] of providers) {
        try {
            const buffer = await provider();
            assertAudioBuffer(buffer);
            return buffer;
        } catch (error) {
            lastError = error;
            console.warn(`[play] ${name} download failed:`, error.message);
        }
    }
    throw lastError || new Error('All audio providers failed.');
}

async function fetchThumbnail(url) {
    if (!/^https?:\/\//i.test(String(url || ''))) return null;
    try {
        const response = await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 15_000,
            maxContentLength: 5 * 1024 * 1024,
            headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'image/*' },
        });
        const contentType = String(response.headers['content-type'] || '').toLowerCase();
        if (!contentType.includes('image/')) return null;
        return Buffer.from(response.data);
    } catch (_) {
        return null;
    }
}

// ===== FIXED SEARCH - NO MORE HEADER OVERFLOW =====

function cleanSearchError(err) {
    // yt-search throws a huge ugly object, hide it
    const msg = String(err?.message || err || '');
    if (msg.includes('Header overflow') || msg.includes('Parse Error') || msg.includes('protocol')) {
        return 'YouTube search blocked, trying backup...';
    }
    return msg.slice(0, 120);
}

function isYouTubeUrl(text) {
    return /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\//i.test(text.trim());
}

function extractVideoIdFromUrl(url) {
    const m = String(url).match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
}

// Method 1: Search via API (most reliable)
async function searchViaAPI(query) {
    const res = await axios.get(`${DAVID_API}/search/youtube`, {
        params: { query },
        timeout: 15000,
        headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
    });
    const data = res.data || {};
    const list = data.results || data.data || data.videos || (Array.isArray(data) ? data : []);
    if (!list?.length) throw new Error('API search empty');
    const v = list[0];
    const videoId = v.videoId || v.id || extractVideoIdFromUrl(v.url || '');
    if (!videoId) throw new Error('API search no videoId');
    return {
        title: v.title || query,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        thumbnail: v.thumbnail || v.thumbnails?.[0]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        timestamp: v.timestamp || v.duration || '',
        author: { name: v.author?.name || v.channel || v.author || 'YouTube' },
    };
}

// Method 2: Scrape YouTube HTML directly (no yt-search)
async function searchViaScrape(query) {
    const res = await axios.get('https://www.youtube.com/results', {
        params: { search_query: query },
        timeout: 15000,
        maxRedirects: 5,
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
            Accept: 'text/html,application/xhtml+xml',
        },
    });
    const html = res.data;
    const match = html.match(/var ytInitialData = ({.*?});<\/script>/s) || html.match(/ytInitialData["']?\s*=\s*({.*?});/s);
    if (!match) throw new Error('Could not parse YouTube page');
    const data = JSON.parse(match[1]);
    const contents = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents || [];
    for (const item of contents) {
        const vr = item.videoRenderer;
        if (vr?.videoId) {
            return {
                title: vr.title?.runs?.[0]?.text || query,
                url: `https://www.youtube.com/watch?v=${vr.videoId}`,
                thumbnail: vr.thumbnail?.thumbnails?.at(-1)?.url || `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
                timestamp: vr.lengthText?.simpleText || '',
                author: { name: vr.ownerText?.runs?.[0]?.text || 'YouTube' },
            };
        }
    }
    throw new Error('No video found in scrape');
}

// Method 3: Old yt-search as last resort
async function searchViaYTS(query) {
    const result = await yts(`${query} official audio`);
    const video = result.videos?.[0];
    if (!video?.url) throw new Error('Could not find that song on YouTube.');
    return video;
}

async function searchSong(query) {
    // If user sent a direct YouTube link, skip search
    if (isYouTubeUrl(query)) {
        const id = extractVideoIdFromUrl(query);
        return {
            title: query,
            url: id ? `https://www.youtube.com/watch?v=${id}` : query,
            thumbnail: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '',
            timestamp: '',
            author: { name: 'YouTube' },
        };
    }

    const methods = [
        ['API', () => searchViaAPI(query)],
        ['Scrape', () => searchViaScrape(query)],
        ['yt-search', () => searchViaYTS(query)],
    ];

    let lastErr = null;
    for (const [name, fn] of methods) {
        try {
            const video = await fn();
            if (video?.url) return video;
        } catch (e) {
            lastErr = e;
            console.warn(`[play] search ${name} failed:`, cleanSearchError(e));
        }
    }
    throw new Error('Could not find that song on YouTube. Try another name or a YouTube link.');
}

async function sendPreview(sock, m, video) {
    const title = video.title || 'YouTube audio';
    const caption = [
        `🎵 *${title}*`,
        video.author?.name ? `👤 ${video.author.name}` : video.author ? `👤 ${video.author}` : '',
        video.timestamp ? `⏱️ ${video.timestamp}` : video.duration ? `⏱️ ${video.duration}` : '',
        '',
        '_Preparing your audio..._',
    ].filter(Boolean).join('\n');
    const thumbnail = await fetchThumbnail(video.thumbnail);
    if (thumbnail) {
        await sock.sendMessage(m.key.remoteJid, { image: thumbnail, caption }, { quoted: m });
    } else {
        await sock.sendMessage(m.key.remoteJid, { text: caption }, { quoted: m });
    }
}

export default {
    command: 'play',
    aliases: ['song', 'music'],
    description: 'Search YouTube, show song preview, and send MP3 audio',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'play <song name or YouTube URL>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const query = args.join(' ').trim();

        if (!query) {
            return ctx.reply(`🎵 *Play*\n\nUsage: \`${prefix}play <song name>\`\nExample: \`${prefix}play Not Like Us\``);
        }

        if (query.length > 100) {
            return ctx.reply('📝 Song name too long! Maximum 100 characters.');
        }

        await ctx.reply(`🔍 Searching YouTube for: *${query}*...`);
        await ctx.react('🔍');

        try {
            const video = await searchSong(query);
            await sendPreview(sock, m, video);

            const audio = await getAudioBuffer(video.url);
            const title = safeFileName(video.title);
            const fileName = `${title}.mp3`;
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qx-play-'));
            const filePath = path.join(tempDir, fileName);

            try {
                fs.writeFileSync(filePath, audio, { mode: 0o600 });

                // Send as document (so user can download the file)
                await sock.sendMessage(m.key.remoteJid, {
                    document: audio,
                    mimetype: 'audio/mpeg',
                    fileName,
                    caption: `🎵 ${video.title}`,
                }, { quoted: m });

                // Send as playable audio (inline player)
                await sock.sendMessage(m.key.remoteJid, {
                    audio,
                    mimetype: 'audio/mpeg',
                    fileName,
                    ptt: false,
                }, { quoted: m });
            } finally {
                fs.rmSync(tempDir, { recursive: true, force: true });
            }

            await ctx.react('✅');
        } catch (error) {
            console.error('[play]', cleanSearchError(error));
            await ctx.react('❌');
       
            const msg = cleanSearchError(error);
            const friendly = msg.includes('trying backup') ? 'Could not find that song. Try another name.' : msg;
            return ctx.reply(`🚫 *PLAY ERROR*\n\n${friendly}`);
        }
    }
};