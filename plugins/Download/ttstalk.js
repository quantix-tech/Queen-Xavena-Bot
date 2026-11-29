import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

// Simple helper to clean the username
function cleanUsername(input) {
    if (!input) return '';
    return String(input).trim().replace(/^@/, '').split('/').pop().split('?')[0];
}

// Self-contained TikTok profile fetcher
async function fetchTikTokProfile(username) {
    try {
        const res = await axios.get(`https://www.tiktok.com/@${username}`, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
            timeout: 15000
        });
        const html = res.data;
        
        // Extract JSON data from the page
        const jsonMatch = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application\/json">([^<]+)<\/script>/);
        if (jsonMatch && jsonMatch[1]) {
            const data = JSON.parse(jsonMatch[1]);
            const user = data.__DEFAULT_SCOPE__?.['webapp.user-detail']?.userInfo?.user;
            const stats = data.__DEFAULT_SCOPE__?.['webapp.user-detail']?.userInfo?.stats;
            
            if (user && stats) {
                return {
                    handle: user.uniqueId,
                    nickname: user.nickname,
                    bio: user.signature,
                    avatar: user.avatarLarger || user.avatarMedium,
                    verified: user.verified,
                    followers: stats.followerCount,
                    following: stats.followingCount,
                    likes: stats.heartCount,
                    videos: stats.videoCount
                };
            }
        }
        return null;
    } catch (err) {
        console.error('[tiktok fetch]', err.message);
        return null;
    }
}

function fmt(n) {
    if (n === null || n === undefined || n === '') return null;
    const num = typeof n === 'string' ? parseFloat(n.replace(/[^\d.]/g, '')) : n;
    if (!Number.isFinite(num)) return String(n);
    if (num >= 1_000_000_000) return (num / 1_000_000_000).toFixed(1) + 'B';
    if (num >= 1_000_000) return (num / 1_000_000).toFixed(1) + 'M';
    if (num >= 1_000) return (num / 1_000).toFixed(1) + 'K';
    return String(num);
}

export default {
    command: 'ttstalk',
    aliases: ['tiktokstalk', 'ttinfo'],
    description: 'Get info on a TikTok account',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'ttstalk <username>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const username = cleanUsername(args.join(' '));

        if (!username) {
            return ctx.reply(`📱 *TikTok Stalk*\n\nUsage: \`${prefix}ttstalk <username>\`\nExample: \`${prefix}ttstalk charlidamelio\``);
        }

        await ctx.react('🔍');

        try {
            const info = await fetchTikTokProfile(username);
            if (!info) {
                await ctx.react('❌');
                return ctx.reply(`❌ Couldn't find TikTok account *@${username}*. Double-check the username.`);
            }

            let out = `📱 *TikTok Account*\n\n`;
            out += `👤 *${info.nickname}*${info.verified ? ' ✅' : ''}\n`;
            out += `🔗 @${info.handle}\n`;
            if (info.bio) out += `📝 ${info.bio}\n`;
            out += `\n`;
            if (fmt(info.followers) !== null) out += `👥 Followers: *${fmt(info.followers)}*\n`;
            if (fmt(info.following) !== null) out += `➡️ Following: *${fmt(info.following)}*\n`;
            if (fmt(info.likes) !== null) out += `❤️ Likes: *${fmt(info.likes)}*\n`;
            if (fmt(info.videos) !== null) out += `🎥 Videos: *${fmt(info.videos)}*\n`;

            if (info.avatar && /^https?:\/\//.test(info.avatar)) {
                try {
                    await sock.sendMessage(m.key.remoteJid, { image: { url: info.avatar }, caption: out }, { quoted: m });
                    await ctx.react('✅');
                    return;
                } catch (_) {}
            }

            await ctx.reply(out);
            await ctx.react('✅');
        } catch (err) {
            console.error('[ttstalk] error:', err.message);
            await ctx.react('❌');
            await ctx.reply('❌ TikTok lookup failed. Try again later.');
        }
    }
};