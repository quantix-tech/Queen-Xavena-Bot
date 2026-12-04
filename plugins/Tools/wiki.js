import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'wiki',
    aliases: ['wikipedia'],
    description: 'Get a Wikipedia summary',
    category: 'Tools',
    ownerOnly: false,
    usage: 'wiki <topic>',

    async execute(sock, m, args, ctx) {
        const topic = args.join(' ');
        if (!topic) return ctx.reply(`📚 *Wikipedia*\n\nUsage: \`${getPrefix()}wiki Albert Einstein\``);

        await ctx.react('📚');
        try {
            const res = await axios.get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topic)}`, { timeout: 10000 });
            const d = res.data;

            if (!d.extract) return ctx.reply(`❌ No article found for *${topic}*.`);

            let text = `📚 *${d.title}*\n\n${d.extract}`;
            if (d.content_urls?.desktop?.page) text += `\n\n🔗 ${d.content_urls.desktop.page}`;

            await ctx.reply(text);
        } catch (e) {
            await ctx.reply(`❌ Could not find "${topic}" on Wikipedia.`);
        }
    }
};