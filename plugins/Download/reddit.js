import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

async function fetchRedditJson(postUrl) {
    // strip query/fragment, append .json
    const clean = postUrl.split('?')[0].split('#')[0].replace(/\/$/, '');
    const res = await axios.get(`${clean}.json`, {
        timeout: 20000,
        headers: { 'User-Agent': 'QueenXavena/1.0' }
    });
    return res.data;
}

function pickMedia(post) {
    // Gallery
    if (post.is_gallery && post.media_metadata) {
        const imgs = [];
        for (const id of Object.keys(post.media_metadata)) {
            const m = post.media_metadata[id];
            if (m?.s?.u) imgs.push(m.s.u.replace(/&amp;/g, '&'));
        }
        if (imgs.length) return { kind: 'gallery', urls: imgs };
    }
    // Reddit-hosted video
    if (post.secure_media?.reddit_video?.fallback_url) {
        return { kind: 'video', url: post.secure_media.reddit_video.fallback_url };
    }
    // Direct URL (image/video/etc)
    if (post.url && /\.(jpe?g|png|gif|webp|mp4)$/i.test(post.url)) {
        return { kind: /\.(mp4)$/i.test(post.url) ? 'video' : 'image', url: post.url };
    }
    // Preview
    if (post.preview?.images?.[0]?.source?.url) {
        return { kind: 'image', url: post.preview.images[0].source.url.replace(/&amp;/g, '&') };
    }
    return null;
}

export default {
    command: 'reddit',
    aliases: ['rd', 'rdl'],
    description: 'Download media from a Reddit post',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'reddit <post_url>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const url = args[0];
        if (!url || !/reddit\.com|redd\.it|reddit\.it/i.test(url)) {
            return ctx.reply(`📥 *Reddit Downloader*\n\nUsage: \`${prefix}reddit <post_url>\`\nExample: \`${prefix}reddit https://reddit.com/r/aww/comments/...\``);
        }

        await ctx.react('⏳');

        try {
            // Short links / direct domains — resolve them
            if (/redd\.it|reddit\.it/i.test(url)) {
                const res = await axios.head(url, { maxRedirects: 0, validateStatus: () => true });
                const loc = res.headers.location;
                if (loc) return ctx.reply(`🔗 Resolved short link → try \`${prefix}reddit ${loc}\``);
                return ctx.reply('❌ Could not resolve short link.');
            }

            const json = await fetchRedditJson(url);
            const post = json?.[0]?.data?.children?.[0]?.data;
            if (!post) throw new Error('Post data not found.');

            const media = pickMedia(post);
            if (!media) return ctx.reply(`❌ No downloadable media in this post.\n\n*Title:* ${post.title?.slice(0, 100) || 'unknown'}`);

            const caption = `📥 *${post.title?.slice(0, 100) || 'Reddit Post'}*\n\n👤 u/${post.author}\n📊 ⬆️ ${post.score?.toLocaleString() || 0}`;

            if (media.kind === 'image') {
                await sock.sendMessage(m.key.remoteJid, {
                    image: { url: media.url },
                    caption
                }, { quoted: m });
            } else if (media.kind === 'video') {
                await sock.sendMessage(m.key.remoteJid, {
                    video: { url: media.url },
                    caption
                }, { quoted: m });
            } else if (media.kind === 'gallery') {
                for (let i = 0; i < media.urls.length; i++) {
                    await sock.sendMessage(m.key.remoteJid, {
                        image: { url: media.urls[i] },
                        caption: i === 0 ? `${caption}\n\n_Gallery: ${media.urls.length} images_` : ''
                    }, i === 0 ? { quoted: m } : undefined);
                }
            }

            await ctx.react('✅');
        } catch (err) {
            console.error('[reddit]', err.message);
            await ctx.react('❌');
            await ctx.reply(`❌ Failed: ${err.message}`);
        }
    }
};