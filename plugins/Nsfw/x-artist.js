import axios from 'axios';
import * as cheerio from 'cheerio';
import { getPrefix } from '../../lib/config.js';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function fetchArtists(page = 1) {
    const url = page === 1
        ? 'https://www.xnxx.com/pornstars'
        : `https://www.xnxx.com/pornstars/${page}`;
    const { data: html } = await axios.get(url, {
        headers: {
            'User-Agent': USER_AGENT,
            'Accept-Language': 'en-US,en;q=0.9',
            'Referer': 'https://www.xnxx.com/'
        },
        timeout: 20000
    });

    const $ = cheerio.load(html);
    const artists = [];

    // XNXX pornstars page uses thumb-blocks with name + link
    $('a').each((_, el) => {
        const href = $(el).attr('href') || '';
        const name = $(el).text().trim();
        if (!href.includes('/pornstar/') && !href.includes('/pornstars/')) return;
        if (!name || name.length < 2 || name.length > 40) return;
        if (artists.find(a => a.name.toLowerCase() === name.toLowerCase())) return;
        artists.push({ name, link: href.startsWith('/') ? 'https://www.xnxx.com' + href : href });
    });

    return artists.slice(0, 30);
}

export default {
    command: 'xartist',
    aliases: ['xartists', 'xnxxartist', 'pornstars'],
    description: 'List XNXX artists / pornstars',
    category: 'NSFW',
    ownerOnly: false,
    usage: 'xartist [page]',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const page = parseInt(args[0], 10) || 1;

        if (page < 1 || page > 50) {
            return ctx.reply('📝 Page must be 1 - 50.');
        }

        await ctx.reply(`🔍 Fetching artists page ${page}...`);
        await ctx.react('🔍');

        try {
            const artists = await fetchArtists(page);
            if (!artists.length) {
                return ctx.reply('❌ No artists found.');
            }

            const list = artists.map((a, i) => `*${i + 1}.* ${a.name}`).join('\n');
            await ctx.reply(
                `⭐ *XNXX Artists — Page ${page}*\n\n${list}\n\n` +
                `Use: \`${prefix}ximg <artist> [count]\`\n` +
                `Example: \`${prefix}ximg mia khalifa 10\`\n` +
                `Next page: \`${prefix}xartist ${page + 1}\``
            );
            await ctx.react('✅');
        } catch (error) {
            console.error('[xartist]', error.message);
            await ctx.react('❌');
            return ctx.reply(`🚫 *XARTIST ERROR*\n\n${error.message}`);
        }
    }
};