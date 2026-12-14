import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

const TMDB_BEARER = 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJkZTU0YThjMjgyODAxYjk1N2ZjOGExODFhYTk0NjE3YyIsIm5iZiI6MTc4MDI3NTA3MS4yNDEsInN1YiI6IjZhMWNkNzdmNGUyZjc2ZWY5Yzg4MDFjNCIsInNjb3BlcyI6WyJhcGlfcmVhZCJdLCJ2ZXJzaW9uIjoxfQ.-Fs4i0QMYRdAU6jXj-v8E9kyhPWVxKvTMjDJ7vKnCNk';
const TMDB_BASE = 'https://api.themoviedb.org/3';
const IMG_BASE = 'https://image.tmdb.org/t/p/w500';
const TMDB_HDR = { accept: 'application/json', Authorization: `Bearer ${TMDB_BEARER}` };

// Movie download providers — same family as the play command
const MOVIE_PROVIDERS = [
    { name: 'Supreme',      build: (id, q) => `https://apissupreme.vercel.app/media/movie?apikey=supreme&tmdb=${id}&quality=${q}` },
    { name: 'David Cyril',  build: (id, q) => `https://apis.davidcyril.name.ng/download/movie?tmdb=${id}&quality=${q}` },
    { name: 'Prexzy',       build: (id, q) => `https://prexzyapis.com/download/movie?tmdb=${id}&quality=${q}` }
];

const MAX_MOVIE_BYTES = 1900 * 1024 * 1024; // 1.9GB — under WhatsApp's max

// ─── TMDB helpers ───
async function tmdbSearch(query) {
    const r = await axios.get(`${TMDB_BASE}/search/movie`, {
        params: { query, include_adult: false, language: 'en-US', page: 1 },
        headers: TMDB_HDR, timeout: 15000,
    });
    return r.data?.results || [];
}

async function tmdbDetails(id) {
    const r = await axios.get(`${TMDB_BASE}/movie/${id}`, {
        params: { append_to_response: 'credits,external_ids,videos' },
        headers: TMDB_HDR, timeout: 15000,
    });
    return r.data || {};
}

function streamLinks(tmdbId) {
    return [
        `https://ezvidapi.com/embed/movie/${tmdbId}?provider=vidsrc`,
        `https://vidsrc.to/embed/movie/${tmdbId}`,
        `https://vidsrc.me/embed/movie?tmdb=${tmdbId}`,
    ];
}

// ─── Extract a download URL from a provider response ───
function extractMovieUrl(data) {
    if (!data || typeof data !== 'object') return null;

    const tryValue = (v) => {
        if (typeof v === 'string' && /^https?:\/\//i.test(v)) return v;
        if (Array.isArray(v)) {
            for (const item of v) {
                const found = tryValue(item);
                if (found) return found;
            }
        }
        return null;
    };

    // Common top-level shapes
    const direct = [
        data.download_url, data.downloadUrl, data.url, data.link,
        data.file, data.fileUrl, data.video_url, data.videoUrl,
        data.data?.download_url, data.data?.downloadUrl, data.data?.url,
        data.data?.link, data.data?.file, data.data?.video_url,
        data.result?.download_url, data.result?.downloadUrl,
        data.result?.url, data.result?.link,
        data.results?.length ? data.results[0] : null
    ];

    for (const c of direct) {
        const v = tryValue(c);
        if (v) return v;
    }

    // Deep walk
    const seen = new Set();
    const walk = (node) => {
        if (!node || typeof node !== 'object' || seen.has(node)) return null;
        seen.add(node);
        for (const [k, v] of Object.entries(node)) {
            if (typeof v === 'string' && /^https?:\/\//i.test(v) && /(download|\.mp4|movie|video|file)/i.test(k + ' ' + v)) {
                return v;
            }
            if (v && typeof v === 'object') {
                const inner = walk(v);
                if (inner) return inner;
            }
        }
        return null;
    };

    return walk(data);
}

// ─── Download the full movie file ───
async function downloadMovie(tmdbId, quality, onProgress) {
    let lastError = null;

    for (const provider of MOVIE_PROVIDERS) {
        try {
            if (onProgress) await onProgress(`Contacting ${provider.name}...`);

            const apiUrl = provider.build(tmdbId, quality);
            const res = await axios.get(apiUrl, { timeout: 30000 });

            const fileUrl = extractMovieUrl(res.data);
            if (!fileUrl) {
                lastError = new Error(`${provider.name}: no download URL in response`);
                continue;
            }

            if (onProgress) await onProgress(`Downloading from ${provider.name}...`);

            const fileRes = await axios.get(fileUrl, {
                responseType: 'arraybuffer',
                timeout: 15 * 60 * 1000, // 15 minutes
                maxContentLength: MAX_MOVIE_BYTES,
                maxBodyLength: MAX_MOVIE_BYTES,
                onDownloadProgress: (evt) => {
                    if (onProgress && evt.total) {
                        const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
                        const mb = (evt.loaded / 1024 / 1024).toFixed(1);
                        onProgress(`Downloading from ${provider.name}... ${pct}% (${mb}MB)`);
                    }
                }
            });

            const buffer = Buffer.from(fileRes.data);
            if (buffer.length < 1024 * 1024) {
                lastError = new Error(`${provider.name}: file too small (${buffer.length} bytes)`);
                continue;
            }

            return { buffer, provider: provider.name };
        } catch (err) {
            lastError = err;
            console.error(`[movie] ${provider.name} failed:`, err.message);
        }
    }

    throw lastError || new Error('All movie providers failed.');
}

// ─── Main command ───
export default {
    command: 'movie',
    aliases: ['movies', 'film', 'moviedl'],
    description: 'Search a movie and send the movie file',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'movie <title> [quality]',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;

        if (!args.length) {
            return ctx.reply(
                `🎬 *Movie Downloader*\n\n` +
                `*Usage:*\n\`${prefix}movie <title>\` — download the movie\n\`${prefix}movie <title> <quality>\` — e.g. \`480p\`, \`720p\`, \`1080p\`\n\n` +
                `*Examples:*\n\`${prefix}movie inception\`\n\`${prefix}movie avengers 480p\``
            );
        }

        // Parse optional quality
        const lastArg = args[args.length - 1].toLowerCase();
        const validQualities = ['360p', '480p', '720p', '1080p'];
        const isQuality = validQualities.includes(lastArg);
        const quality = isQuality ? lastArg : '480p';
        const query = isQuality ? args.slice(0, -1).join(' ').trim() : args.join(' ').trim();

        if (!query) return ctx.reply('❌ Please provide a movie title.');

        try {
            await ctx.react('🔍');

            // 1. Search TMDB
            const results = await tmdbSearch(query);
            if (!results.length) {
                await ctx.react('❌');
                return ctx.reply(`❌ No movies found for *${query}*.`);
            }

            const best = results[0];
            const details = await tmdbDetails(best.id);

            const title = details.title || best.title || query;
            const year = (details.release_date || best.release_date || '').slice(0, 4) || '—';
            const rating = details.vote_average ? `${details.vote_average.toFixed(1)}/10` : 'N/A';
            const runtime = details.runtime ? `${details.runtime} min` : 'N/A';
            const genres = (details.genres || []).map(g => g.name).join(', ') || 'N/A';
            const overview = (details.overview || best.overview || 'No synopsis available.').slice(0, 300);
            const director = (details.credits?.crew || []).find(c => c.job === 'Director')?.name || 'N/A';
            const cast = (details.credits?.cast || []).slice(0, 4).map(c => c.name).join(', ') || 'N/A';
            const poster = details.poster_path ? `${IMG_BASE}${details.poster_path}` : null;
            const tmdbId = details.id || best.id;

            // 2. Send the info card (poster + info)
            let infoText = `🎬 *${title}* (${year})\n━━━━━━━━━━━━━━━━━━━━\n`;
            infoText += `⭐ *Rating:* ${rating}\n`;
            infoText += `🎭 *Genre:* ${genres}\n`;
            infoText += `⏱️ *Runtime:* ${runtime}\n`;
            infoText += `🎬 *Director:* ${director}\n`;
            infoText += `🌟 *Cast:* ${cast}\n`;
            infoText += `━━━━━━━━━━━━━━━━━━━━\n`;
            infoText += `📖 ${overview}\n`;
            infoText += `━━━━━━━━━━━━━━━━━━━━\n`;
            infoText += `📥 *Downloading:* ${quality}`;

            if (poster) {
                try {
                    await sock.sendMessage(jid, { image: { url: poster }, caption: infoText }, { quoted: m });
                } catch {
                    await ctx.reply(infoText);
                }
            } else {
                await ctx.reply(infoText);
            }

            // 3. Status message that will be edited as download progresses
            const statusMsg = await ctx.reply(`⏳ *Preparing download...*\n\n_Source: ${quality}_`);

            const editStatus = async (text) => {
                try {
                    await sock.sendMessage(jid, { text, edit: statusMsg.key });
                } catch (e) {}
            };

            // 4. Try to download the movie
            let movieData = null;
            try {
                movieData = await downloadMovie(tmdbId, quality, editStatus);
            } catch (err) {
                console.error('[movie] download failed:', err.message);
            }

            // 5. Send the movie file if download succeeded
            if (movieData && movieData.buffer) {
                const sizeMB = (movieData.buffer.length / 1024 / 1024).toFixed(1);
                await editStatus(`✅ *Download complete!*\n\n📦 *Size:* ${sizeMB}MB\n📡 *Source:* ${movieData.provider}\n\n_Sending file..._`);

                const safeTitle = title.replace(/[^\w\s-]/g, '').trim() || 'movie';
                const fileName = `${safeTitle}_${year}_${quality}.mp4`;

                try {
                    await sock.sendMessage(jid, {
                        document: movieData.buffer,
                        fileName,
                        mimetype: 'video/mp4',
                        caption: `🎬 *${title}* (${year})\n\n📥 *Quality:* ${quality}\n📦 *Size:* ${sizeMB}MB\n📡 *Source:* ${movieData.provider}`
                    }, { quoted: m });

                    await ctx.react('✅');
                    return;
                } catch (sendErr) {
                    console.error('[movie] send failed:', sendErr.message);
                    await editStatus(`⚠️ *Download succeeded but could not send.*\n\n📦 *Size:* ${sizeMB}MB — too large for WhatsApp on this client.\n\n_Error: ${sendErr.message}_`);

                    // Fall through to stream links
                }
            } else {
                await editStatus(`⚠️ *Download failed.*\n\n_No provider could deliver this movie._`);
            }

            // 6. Fall back to stream links
            const links = streamLinks(tmdbId);
            let fallbackText = `🎬 *${title}* (${year})\n\n`;
            fallbackText += `_Direct download isn't available right now, but you can stream it here:_\n\n`;
            links.forEach((l, i) => { fallbackText += `${i + 1}. ${l}\n`; });
            fallbackText += `\n_Open in browser to watch._`;

            await ctx.reply(fallbackText);

        } catch (err) {
            console.error('[movie] fatal error:', err.message);
            await ctx.react('❌');
            await ctx.reply(`❌ Movie command failed: ${err.message}`);
        }
    }
};