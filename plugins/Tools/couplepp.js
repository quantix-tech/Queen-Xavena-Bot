import { getPrefix } from '../../lib/config.js';
import { getCouplePics } from '../../lib/pinterest.js';

export default {
    command: 'couplepp',
    aliases: ['cpp', 'couplepic'],
    description: 'Get a matching couple profile picture (Male & Female)',
    category: 'Tools',
    ownerOnly: false,
    usage: 'couplepp',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        await ctx.react('🔍');

        try {
            const pics = await getCouplePics();
            if (!pics) {
                await ctx.react('❌');
                return ctx.reply(`❌ Could not find couple pictures right now. The Pinterest API might be down.`);
            }

            // Send Male Pic
            await sock.sendMessage(m.key.remoteJid, {
                image: { url: pics.malePic },
                caption: `👨 *Male Profile Picture*`
            }, { quoted: m });

            // Send Female Pic
            await sock.sendMessage(m.key.remoteJid, {
                image: { url: pics.femalePic },
                caption: `👩 *Female Profile Picture*`
            }, { quoted: m });

            await ctx.react('✅');

        } catch (err) {
            console.error('[couplepp]', err);
            await ctx.react('❌');
            await ctx.reply(`❌ Failed to fetch images: ${err.message}`);
        }
    }
};