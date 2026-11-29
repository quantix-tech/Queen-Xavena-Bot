import axios from 'axios';
import * as cheerio from 'cheerio';
import { getPrefix } from '../../lib/config.js';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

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

        const thumbnail = img.attr('data-src') || img.attr('src') || '';
        if (!thumbnail) return;

        results.push({
            title: (a.attr('title') || img.attr('alt') || 'No title').trim(),
            video_link: link,
            thumbnail,
            duration: $(el).find('.duration').text().trim() || '',
            views: $(el).find('.metadata .right').text().trim() || ''
        });
    });

    return results;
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

export default {
    command: 'ximg',
    aliases: ['xnxximg', 'xvideosimg', 'xvimg'],
    description: 'Search XNXX artist and send pics, default 5, add number for more',
    category: 'NSFW',
    ownerOnly: false,
    usage: 'ximg <artist> [count]',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();

        if (!args.length) {
            return ctx.reply(
                `🖼️ *XImg*\n\nUsage: \`${prefix}ximg <artist> [count]\`\n` +
                `Example: \`${prefix}ximg mia khalifa\` — gets 5 pics\n` +
                `Example: \`${prefix}ximg mia khalifa 10\` — gets 10 pics`
            );
        }

        // Last arg is count if it's a number: "mia khalifa 10" -> query="mia khalifa", count=10
        let count = 5;
        let queryArgs = [...args];
        const last = args[args.length - 1];
        if (/^\d+$/.test(last)) {
            count = parseInt(last, 10);
            queryArgs = args.slice(0, -1);
        }

        if (count < 1) count = 1;
        if (count > 10) count = 10;

        const query = queryArgs.join(' ').trim();
        if (!query) {
            return ctx.reply(`🖼️ Usage: \`${prefix}ximg <artist> [count]\``);
        }
        if (query.length > 100) {
            return ctx.reply('📝 Search too long! Maximum 100 characters.');
        }

        await ctx.reply(`🔍 Searching pics for: *${query}* (${count})...`);
        await ctx.react('🔍');

        try {
            const results = await searchXnxx(query);
            if (!results.length) {
                return ctx.reply('❌ No images found for that artist.');
            }

            let sent = 0;
            for (const video of results.slice(0, count)) {
                try {
                    const thumbnail = await fetchThumbnail(video.thumbnail);
                    if (!thumbnail) continue;

                    await sock.sendMessage(m.key.remoteJid, {
                        image: thumbnail,
                        caption: `⭐ *${query}*\n🎬 ${video.title}\n⏱️ ${video.duration} | 👁️ ${video.views}\n🔗 ${video.video_link}`,
                    }, { quoted: m });
                    sent++;
                } catch (error) {
                    console.warn(`[ximg] ${video.video_link} failed:`, error.message);
                }
            }

            if (!sent) {
                return ctx.reply('❌ Found results but could not download any thumbnails.');
            }

            await ctx.react('✅');
        } catch (error) {
            console.error('[ximg]', error.message);
            await ctx.react('❌');
            return ctx.reply(`🚫 *XIMG ERROR*\n\n${error.message}`);
        }
    }
};