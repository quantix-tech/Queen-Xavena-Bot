import { getPrefix } from '../../lib/config.js';
import { sendAnimeNsfw } from '../../lib/animeNsfw.js';

export default {
    command: 'creampie',
    description: 'Send an Anime creampie image',
    category: 'NSFW',
    ownerOnly: false,
    usage: 'creampie',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();

        try {
            await sendAnimeNsfw({ sock, msg: m, from: m.key.remoteJid, reply: ctx.reply }, 'creampie');

        } catch (err) {
            console.error('creampie error:', err);

            await ctx.reply(`❌ Failed to send creampie image.`);
        }
    }
};