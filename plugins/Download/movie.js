import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

const TMDB_BEARER = 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJkZTU0YThjMjgyODAxYjk1N2ZjOGExODFhYTk0NjE3YyIsIm5iZiI6MTc4MDI3NTA3MS4yNDEsInN1YiI6IjZhMWNkNzdmNGUyZjc2ZWY5Yzg4MDFjNCIsInNjb3BlcyI6WyJhcGlfcmVhZCJdLCJ2ZXJzaW9uIjoxfQ.-Fs4i0QMYRdAU6jXj-v8E9kyhPWVxKvTMjDJ7vKnCNk';
const TMDB_BASE  = 'https://api.themoviedb.org/3';
const IMG_BASE   = 'https://image.tmdb.org/t/p/w500';
const TMDB_HDR   = { accept: 'application/json', Authorization: `Bearer ${TMDB_BEARER}` };
const PREXZY_DL  = 'https://prexzyapis.com/download/youtube-video';

const QUALITY_MAP = {
    '360p': ['480p', '360p', '720p', '1080p'],
    '480p': ['480p', '720p', '1080p'],
    '720p': ['720p', '1080p', '480p'],
};
const VALID_QUALITIES = Object.keys(QUALITY_MAP);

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

function pickTrailerKey(videos) {
    if (!Array.isArray(videos?.results)) return null;
    const order = ['Official Trailer', 'Trailer', 'Teaser', 'Clip', 'Featurette'];
    for (const label of order) {
        const found = videos.results.find(
            v => v.site === 'YouTube' && v.type !== 'Bloopers' &&
                 v.name?.toLowerCase().includes(label.toLowerCase())
        );
        if (found) return found.key;
    }
    return videos.results.find(v => v.site === 'YouTube')?.key || null;
}

async function downloadTrailer(ytKey) {
    const ytUrl = `https://www.youtube.com/watch?v=${ytKey}`;
    try {
        const r = await axios.get(PREXZY_DL, { params: { url: ytUrl }, timeout: 30000 });
        const d = r.data;
        const url = d?.data?.url || d?.data?.video || d?.result?.url || d?.url || d?.link || null;
        return { url, ytUrl };
    } catch (e) {
        console.error('[movie] trailer download failed:', e.message);
        return { url: null, ytUrl };
    }
}

function streamLinks(tmdbId) {
    return [
        `https://ezvidapi.com/embed/movie/${tmdbId}?provider=vidsrc`,
        `https://vidsrc.to/embed/movie/${tmdbId}`,
        `https://vidsrc.me/embed/movie?tmdb=${tmdbId}`,
    ];
}

export default {
    command: 'movie',
    aliases: ['movies', 'film', 'moviedl'],
    description: 'Search movies and send info card + trailer',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'movie <title> [360p|480p|720p]',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;

        if (!args.length) {
            return ctx.reply(
                `🎬 *Movie Search*\n\n` +
                `📌 *Info + Trailer:*\n\`${prefix}movie <title>\`\n\n` +
                `▶️ *Stream Links:*\n` +
                `\`${prefix}movie <title> 360p\`\n` +
                `\`${prefix}movie <title> 480p\`\n` +
                `\`${prefix}movie <title> 720p\`\n\n` +
                `🎯 *Examples:*\n` +
                `\`${prefix}movie inception\`\n` +
                `\`${prefix}movie avengers 480p\``
            );
        }

        const lastArg = args[args.length - 1].toLowerCase();
        const isStreamReq = VALID_QUALITIES.includes(lastArg);
        const requestedQuality = isStreamReq ? lastArg : null;
        const query = isStreamReq ? args.slice(0, -1).join(' ').trim() : args.join(' ').trim();

        if (!query) return ctx.reply('❌ Please provide a movie title.');

        try {
            await ctx.react('🔍');

            const results = await tmdbSearch(query);
            if (!results.length) {
                await ctx.react('❌');
                return ctx.reply(`❌ No movies found for *${query}*.`);
            }

            const best = results[0];
            const details = await tmdbDetails(best.id);

            const title    = details.title || best.title || query;
            const year     = (details.release_date || best.release_date || '').slice(0, 4) || '—';
            const rating   = details.vote_average ? `${details.vote_average.toFixed(1)}/10` : 'N/A';
            const runtime  = details.runtime ? `${details.runtime} min` : 'N/A';
            const genres   = (details.genres || []).map(g => g.name).join(', ') || 'N/A';
            const overview = (details.overview || best.overview || 'No synopsis available.').slice(0, 300);
            const director = (details.credits?.crew || []).find(c => c.job === 'Director')?.name || 'N/A';
            const cast     = (details.credits?.cast || []).slice(0, 4).map(c => c.name).join(', ') || 'N/A';
            const poster   = details.poster_path ? `${IMG_BASE}${details.poster_path}` : null;
            const tmdbId   = details.id || best.id;

            // ─── STREAM MODE ───
            if (isStreamReq) {
                await ctx.react('▶️');
                const links = streamLinks(tmdbId);

                let txt = `🎬 *${title}* (${year})\n━━━━━━━━━━━━━━━━━━━━\n`;
                txt += `📹 *Quality:* ${requestedQuality}\n━━━━━━━━━━━━━━━━━━━━\n`;
                txt += `▶️ *Stream Links:*\n`;
                links.forEach((l, i) => { txt += `${i + 1}. ${l}\n`; });
                txt += `\n_Open in browser to watch_ 🍿`;

                if (poster) {
                    try { await sock.sendMessage(jid, { image: { url: poster }, caption: txt }, { quoted: m }); }
                    catch { await ctx.reply(txt); }
                } else {
                    await ctx.reply(txt);
                }
                await ctx.react('✅');
                return;
            }

            // ─── INFO + TRAILER MODE ───
            await ctx.react('🎬');

            let infoText = `🎬 *${title}* (${year})\n━━━━━━━━━━━━━━━━━━━━\n`;
            infoText += `⭐ *Rating:* ${rating}\n`;
            infoText += `🎭 *Genre:* ${genres}\n`;
            infoText += `⏱️ *Runtime:* ${runtime}\n`;
            infoText += `🎬 *Director:* ${director}\n`;
            infoText += `🌟 *Cast:* ${cast}\n`;
            infoText += `━━━━━━━━━━━━━━━━━━━━\n`;
            infoText += `📖 ${overview}\n`;
            infoText += `━━━━━━━━━━━━━━━━━━━━\n`;
            infoText += `▶️ *Stream:*\n`;
            infoText += `\`${prefix}movie ${title} 360p\`\n`;
            infoText += `\`${prefix}movie ${title} 480p\`\n`;
            infoText += `\`${prefix}movie ${title} 720p\``;

            if (poster) {
                try { await sock.sendMessage(jid, { image: { url: poster }, caption: infoText }, { quoted: m }); }
                catch { await ctx.reply(infoText); }
            } else {
                await ctx.reply(infoText);
            }

            // Trailer
            const trailerKey = pickTrailerKey(details.videos);
            if (!trailerKey) {
                await ctx.react('✅');
                return;
            }

            await ctx.react('⬇️');
            const trailer = await downloadTrailer(trailerKey);

            if (trailer.url) {
                const trailerCaption = `🎬 *${title}* — Official Trailer\n━━━━━━━━━━━━━━━━━━━━\n⭐ ${rating}  🎭 ${genres}  ⏱️ ${runtime}\n━━━━━━━━━━━━━━━━━━━━`;
                try {
                    await sock.sendMessage(jid, { video: { url: trailer.url }, caption: trailerCaption, mimetype: 'video/mp4' }, { quoted: m });
                } catch (e) {
                    console.error('[movie] video send failed:', e.message);
                    await ctx.reply(`▶️ *Trailer:* ${trailer.ytUrl}`);
                }
            } else {
                await ctx.reply(`▶️ *Trailer:* ${trailer.ytUrl}`);
            }
            await ctx.react('✅');

        } catch (err) {
            console.error('[movie] fatal error:', err.message);
            await ctx.react('❌');
            await ctx.reply('❌ Movie command failed. Please try again later.');
        }
    }
};