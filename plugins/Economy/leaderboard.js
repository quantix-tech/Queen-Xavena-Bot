import sharp from 'sharp';
import { getPrefix } from '../../lib/config.js';
import { getAllUsers, isSupremeId } from '../../lib/economy.js';
import { extractRawId, getGroupMetadata } from '../../lib/utils.js';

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

        const sorted = Object.entries(users)
            .map(([id, data]) => ({
                id,
                net: isSupremeId(id) ? Infinity : (data.wallet || 0) + (data.bank || 0),
                isSupreme: isSupremeId(id)
            }))
            .sort((a, b) => {
                if (a.isSupreme) return -1;
                if (b.isSupreme) return 1;
                return b.net - a.net;
            })
            .slice(0, 10);

        if (sorted.length === 0) return ctx.reply('📊 No economy data yet.');

        // ─── BUILD NAME MAP (handles LID + phone) ───
        // For each economy user ID (which may be a LID), find their push name
        // by matching against every field WhatsApp provides in the group metadata.
        let nameMap = {};

        if (jid.endsWith('@g.us')) {
            try {
                const metadata = await getGroupMetadata(sock, jid);

                // Build a flat map of every possible ID form → push name
                for (const p of metadata.participants) {
                    const name = p.notify || p.name;
                    if (!name) continue;

                    const forms = new Set();
                    if (p.id) forms.add(extractRawId(p.id));
                    if (p.phoneNumber) forms.add(extractRawId(p.phoneNumber));
                    if (p.lid) forms.add(extractRawId(p.lid));

                    for (const form of forms) {
                        if (form && form.length >= 5) nameMap[form] = name;
                    }
                }
            } catch (e) {
                console.error('[leaderboard] metadata fetch failed:', e.message);
            }
        }

        // If we couldn't get any names (DM chat), try to resolve via fetchStatus
        if (Object.keys(nameMap).length === 0) {
            for (const u of sorted) {
                if (u.isSupreme) continue;
                try {
                    const status = await sock.fetchStatus(`${u.id}@s.whatsapp.net`);
                    if (status?.setAt) {
                        // fetchStatus doesn't return a name reliably, but we tried
                    }
                } catch (e) {}
            }
        }

        // ─── RENDER SVG ───
        const rows = sorted.map((u, i) => {
            const rankEmoji = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
            
            // Resolve name: pushname from group map, else fallback to number
            let displayName;
            if (u.isSupreme) {
                displayName = '👑 SUPREME OWNER';
            } else {
                displayName = nameMap[u.id] || `+${u.id}`;
            }
            if (displayName.length > 22) displayName = displayName.substring(0, 20) + '...';

            const netWorth = u.isSupreme ? '∞' : u.net.toLocaleString();
            const color = u.isSupreme ? '#ffd166' : (i === 0 ? '#00e5ff' : '#ffffff');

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