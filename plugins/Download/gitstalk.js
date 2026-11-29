import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'gitstalk',
    aliases: ['ghstalk', 'githubstalk', 'ghinfo'],
    description: 'Get info on a GitHub user profile',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'gitstalk <username>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const username = args[0];

        if (!username) {
            return ctx.reply(`🐙 *GitHub Stalker*\n\nUsage: \`${prefix}gitstalk <username>\`\nExample: \`${prefix}gitstalk torvalds\``);
        }

        await ctx.react('🔍');

        try {
            const res = await axios.get(`https://api.github.com/users/${username}`, {
                headers: { 
                    'User-Agent': 'QueenXavena/1.0',
                    'Accept': 'application/vnd.github+json'
                },
                timeout: 15000
            });

            const data = res.data;

            // Format numbers nicely (e.g. 1.2K, 3.4M)
            const fmt = (n) => {
                if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
                if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
                return n.toString();
            };

            let out = `🐙 *GitHub Profile*\n\n`;
            out += `👤 *Name:* ${data.name || data.login}\n`;
            out += `🔗 *Username:* @${data.login}\n`;
            if (data.bio) out += `📝 *Bio:* ${data.bio}\n`;
            if (data.company) out += `🏢 *Company:* ${data.company}\n`;
            if (data.location) out += `📍 *Location:* ${data.location}\n`;
            if (data.blog) out += `🌐 *Website:* ${data.blog}\n`;
            out += `\n📊 *Stats:*\n`;
            out += `├ 📦 Repos: *${data.public_repos}*\n`;
            out += `├ 👥 Followers: *${fmt(data.followers)}*\n`;
            out += `├ ➡️ Following: *${fmt(data.following)}*\n`;
            out += `└ 📅 Joined: *${new Date(data.created_at).toLocaleDateString()}*\n`;
            out += `\n> Powered by Queen Xavena`;

            // Send with avatar if available
            if (data.avatar_url) {
                await sock.sendMessage(m.key.remoteJid, {
                    image: { url: data.avatar_url },
                    caption: out
                }, { quoted: m });
            } else {
                await ctx.reply(out);
            }

            await ctx.react('✅');

        } catch (err) {
            console.error('[gitstalk]', err.message);
            await ctx.react('❌');

            if (err.response && err.response.status === 404) {
                return ctx.reply(`❌ GitHub user *${username}* not found.`);
            }
            if (err.response && err.response.status === 403) {
                return ctx.reply('⏱️ GitHub API rate limit reached. Try again in a few minutes.');
            }
            
            return ctx.reply(`❌ Failed to fetch GitHub profile: ${err.message}`);
        }
    }
};