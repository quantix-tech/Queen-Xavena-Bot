import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

function extractTrackId(url) {
    const m = String(url).match(/spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist)\/([A-Za-z0-9]+)/);
    return m ? { type: m[1], id: m[2] } : null;
}

export default {
    command: 'spotify',
    aliases: ['sp', 'spot'],
    description: 'Get Spotify track info card with artwork',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'spotify <url>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const url = args[0];
        const parsed = url ? extractTrackId(url) : null;

        if (!parsed) {
            return ctx.reply(`🎵 *Spotify Info*\n\nUsage: \`${prefix}spotify <track_url>\`\nExample: \`${prefix}spotify https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC\``);
        }

        await ctx.react('🎵');

        try {
            const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`;
            const res = await axios.get(oembedUrl, { timeout: 15000 });
            const data = res.data;

            if (!data || !data.title) throw new Error('No metadata returned.');

            const caption =
                `🎵 *${data.title}*\n\n` +
                `👤 *Artist:* ${data.author_name || 'Unknown'}\n` +
                `🎼 *Type:* ${parsed.type.charAt(0).toUpperCase() + parsed.type.slice(1)}\n` +
                `🔗 ${url}\n\n` +
                `_Spotify API does not provide full-track downloads without auth. Use this as a reference, or pair with \`.play ${data.title} ${data.author_name || ''}\` to grab the audio from YouTube._`;

            if (data.thumbnail_url) {
                await sock.sendMessage(m.key.remoteJid, {
                    image: { url: data.thumbnail_url },
                    caption
                }, { quoted: m });
            } else {
                await ctx.reply(caption);
            }

            await ctx.react('✅');
        } catch (err) {
            console.error('[spotify]', err.message);
            await ctx.react('❌');
            await ctx.reply(`❌ Could not fetch Spotify info: ${err.message}`);
        }
    }
};