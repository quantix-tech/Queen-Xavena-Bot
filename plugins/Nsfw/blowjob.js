import { getPrefix } from '../../lib/config.js';
import { sendAnimeNsfw } from '../../lib/animeNsfw.js';

export default {
    command: 'blowjob',
    description: 'Send an Anime blowjob image',
    category: 'Anime',
    ownerOnly: false,
    usage: 'blowjob',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();

        try {
            await sendAnimeNsfw({ sock, msg: m, from: m.key.remoteJid, reply: ctx.reply }, 'blowjob');
       
        } catch (err) {
            console.error('blowjob error:', err);
         
            await ctx.reply(`❌ Failed to send blowjob image.`);
        }
    }
};