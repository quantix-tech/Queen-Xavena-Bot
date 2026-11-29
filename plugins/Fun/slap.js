import { getAnimeImage } from '../../lib/animeImages.js';
import { getTargetJid } from '../../lib/helpers.js';
import { fetchGifBuffer } from '../../lib/downloadHelpers.js';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'slap',
    aliases: [],
    description: 'Sends a slap gif, optionally tagging someone',
    category: 'Fun',
    ownerOnly: false,
    usage: 'slap @user',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const senderJid = m.key.participant || m.key.remoteJid;
        const target = getTargetJid(m, args);

        try {
         

            // 1. Fetch the GIF URL
            const url = await getAnimeImage('slap');
            
            // 2. Download the GIF buffer
            const buffer = await fetchGifBuffer(url);

            // 3. Build the text
            const senderName = `@${senderJid.split('@')[0]}`;
            let text = '';
            let mentions = [];

            if (target) {
                const targetName = `@${target.split('@')[0]}`;
                text = `${senderName} slaps ${targetName}`;
                mentions = [senderJid, target];
            } else {
                text = `${senderName} slaps the air!`;
                mentions = [senderJid];
            }

            // 4. Send the video as a GIF
            await sock.sendMessage(jid, {
                video: buffer,
                gifPlayback: true,
                caption: text,
                mentions: mentions
            }, { quoted: m });

        

        } catch (err) {
            console.error('[slap]', err.message);
        
            await ctx.reply(`❌ Failed to fetch slap reaction.\n_Error: ${err.message}_`);
        }
    }
};