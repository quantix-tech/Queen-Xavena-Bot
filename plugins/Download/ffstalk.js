import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'ffstalk',
    aliases: ['ffinfo', 'ffprofile'],
    description: 'Get info on a Free Fire account by UID',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'ffstalk <uid> [region]',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        
        if (!args.length) {
            return ctx.reply(
                `🔥 *Free Fire Stalker*\n\n` +
                `Usage: \`${prefix}ffstalk <uid> [region]\`\n` +
                `Example: \`${prefix}ffstalk 123456789 sg\`\n\n` +
                `*Regions:* sg (Singapore), ind (India), id (Indonesia), br (Brazil), pk (Pakistan), ng (Nigeria)`
            );
        }

        const uid = args[0];
        const region = args[1]?.toLowerCase() || 'sg'; // Default to Singapore

        if (!/^\d+$/.test(uid)) {
            return ctx.reply('❌ Please provide a valid numeric UID.');
        }

        await ctx.react('🔍');

        try {
            // Using a public Free Fire API
            const apiUrl = `https://ff-api-zeta.vercel.app/info?uid=${uid}&region=${region}`;
            const res = await axios.get(apiUrl, { timeout: 15000 });
            const data = res.data;

            if (!data || data.status === 'error' || !data.nickname) {
                await ctx.react('❌');
                return ctx.reply(`❌ Could not find a player with UID *${uid}* in region *${region.toUpperCase()}*.\n\nMake sure the UID and region are correct.`);
            }

            // Format the output
            const name = data.nickname || 'Unknown';
            const level = data.level || 'N/A';
            const rank = data.rank || data.br_rank || 'Unranked';
            const regionStr = (data.region || region).toUpperCase();
            const likes = data.likes || data.likes_count || 0;
            
            let out = `🔥 *Free Fire Profile*\n\n`;
            out += `👤 *Nickname:* ${name}\n`;
            out += `🆔 *UID:* ${uid}\n`;
            out += `🌍 *Region:* ${regionStr}\n`;
            out += `📊 *Level:* ${level}\n`;
            out += `🏆 *Rank:* ${rank}\n`;
            out += `❤️ *Likes:* ${likes.toLocaleString()}\n`;
            
            if (data.guild_name || data.clan_name) {
                out += `🛡️ *Guild:* ${data.guild_name || data.clan_name}\n`;
            }
            
            if (data.creation_time || data.created_at) {
                out += `📅 *Created:* ${data.creation_time || data.created_at}\n`;
            }

            out += `\n> Powered by Queen Xavena`;

            // Send with player avatar if available
            const avatar = data.avatar || data.profile_pic || data.picture;
            if (avatar && /^https?:\/\//i.test(avatar)) {
                try {
                    await sock.sendMessage(m.key.remoteJid, {
                        image: { url: avatar },
                        caption: out
                    }, { quoted: m });
                    await ctx.react('✅');
                    return;
                } catch (imgErr) {
                    // Fall back to text if image fails
                }
            }

            await ctx.reply(out);
            await ctx.react('✅');

        } catch (err) {
            console.error('[ffstalk]', err.message);
            await ctx.react('❌');
            
            if (err.response && err.response.status === 429) {
                return ctx.reply('⏱️ API rate limit reached. Please wait a minute and try again.');
            }
            
            return ctx.reply(`❌ Failed to fetch Free Fire profile.\n\n_Make sure the UID is correct and the region is valid._`);
        }
    }
};