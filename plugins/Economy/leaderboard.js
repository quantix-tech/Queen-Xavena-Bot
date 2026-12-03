import sharp from 'sharp';
import { getPrefix } from '../../lib/config.js';
import { getAllUsers } from '../../lib/economy.js';
import { isSupremeOwner, extractRawId } from '../../lib/utils.js';

export default {
    command: 'leaderboard',
    aliases: ['lb', 'top'],
    description: 'View the richest players',
    category: 'Economy',
    ownerOnly: false,
    usage: 'leaderboard',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const users = getAllUsers();
        
        const isSupreme = await isSupremeOwner(m, sock);
        const supremeId = extractRawId(m.key.participant || m.key.remoteJid);

        // Sort by wallet + bank
        const sorted = Object.entries(users)
            .map(([id, data]) => ({ 
                id, 
                net: (data.wallet || 0) + (data.bank || 0),
                isOwner: id === supremeId && isSupreme
            }))
            .sort((a, b) => {
                if (a.isOwner) return -1;
                if (b.isOwner) return 1;
                return b.net - a.net;
            })
            .slice(0, 10);

        if (sorted.length === 0) {
            return ctx.reply('📊 No economy data yet. Be the first to use `.daily`!');
        }

        // Fetch real names dynamically
        let nameMap = {};
        
        // 1. If in a group, we can get names from group metadata
        if (jid.endsWith('@g.us')) {
            try {
                const metadata = await sock.groupMetadata(jid);
                metadata.participants.forEach(p => {
                    const pRawId = extractRawId(p.id);
                    if (p.notify || p.name) nameMap[pRawId] = p.notify || p.name;
                });
            } catch (e) {}
        }

        // 2. For users NOT in the group (or if in DM), try to fetch their name directly from WhatsApp
        for (const u of sorted) {
            if (nameMap[u.id]) continue; // Skip if we already have the name
            if (u.id === supremeId && isSupreme) continue; // Skip Supreme Owner

            try {
                const targetJid = `${u.id}@s.whatsapp.net`;
                // Using Baileys fetchStatus to get their profile name
                const status = await sock.fetchStatus(targetJid);
                if (status && status.status) {
                    // Baileys sometimes returns their push name in the status object
                    nameMap[u.id] = status.status;
                } else {
                    // Fallback to trying to get the business profile or contacts
                    const biz = await sock.getBusinessProfile(targetJid);
                    if (biz && biz.description) nameMap[u.id] = biz.description;
                }
            } catch (e) {
                // If all fails, we use the number
            }
        }

        // ─── RENDER SVG ───
        const rows = sorted.map((u, i) => {
            const rankEmoji = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
            
            let displayName = u.isOwner ? '👑 SUPREME OWNER' : (nameMap[u.id] || `+${u.id}`);
            // Truncate long names so they don't overlap the net worth
            if (displayName.length > 20) displayName = displayName.substring(0, 18) + '...';
            
            const netWorth = u.isOwner ? '∞' : u.net.toLocaleString();
            const color = u.isOwner ? '#ffd166' : (i === 0 ? '#00e5ff' : '#ffffff');
            
            return `
                <text x="100" y="${220 + i * 55}" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#ffd166">${rankEmoji}</text>
                <text x="180" y="${220 + i * 55}" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="${color}">${displayName}</text>
                <text x="700" y="${220 + i * 55}" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#06d6a0" text-anchor="end">${netWorth}</text>
            `;
        }).join('');

        const svg = `
        <svg width="800" height="${250 + sorted.length * 55}" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#0a0a0a"/>
                    <stop offset="100%" stop-color="#1a1a2e"/>
                </linearGradient>
                <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stop-color="#ffd166"/>
                    <stop offset="100%" stop-color="#9c27b0"/>
                </linearGradient>
            </defs>
            <rect width="800" height="${250 + sorted.length * 55}" rx="30" fill="url(#bg)"/>
            <rect x="5" y="5" width="790" height="${240 + sorted.length * 55}" rx="25" fill="none" stroke="url(#accent)" stroke-width="2"/>
            
            <text x="400" y="80" font-family="Arial, sans-serif" font-size="36" font-weight="bold" fill="#ffffff" text-anchor="middle">🏆 LEADERBOARD</text>
            <text x="400" y="120" font-family="Arial, sans-serif" font-size="18" fill="#00e5ff" text-anchor="middle">Top 10 Richest Players</text>
            
            <line x1="100" y1="150" x2="700" y2="150" stroke="#333" stroke-width="2"/>
            <text x="180" y="180" font-family="Arial, sans-serif" font-size="16" fill="#888">PLAYER</text>
            <text x="700" y="180" font-family="Arial, sans-serif" font-size="16" fill="#888" text-anchor="end">NET WORTH</text>
            <line x1="100" y1="190" x2="700" y2="190" stroke="#333" stroke-width="2"/>
            
            ${rows}
        </svg>
        `;

        try {
            const buffer = await sharp(Buffer.from(svg)).png().toBuffer();
            await sock.sendMessage(jid, {
                image: buffer,
                caption: `🏆 *Leaderboard Updated!*`
            }, { quoted: m });
        } catch (e) {
            await ctx.reply(`❌ Failed to generate leaderboard: ${e.message}`);
        }
    }
};