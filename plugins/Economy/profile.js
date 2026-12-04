import sharp from 'sharp';
import axios from 'axios';
import { getUser, getAllUsers } from '../../lib/economy.js';
import { getPrefix } from '../../lib/config.js';
import { getRealJid, extractRawId, isSupremeOwner } from '../../lib/utils.js';
import { getItem } from '../../lib/shopItems.js';

export default {
    command: 'profile',
    aliases: ['bal', 'balance', 'me'],
    description: 'View your economy profile card',
    category: 'Economy',
    ownerOnly: false,
    usage: 'profile [@user]',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;

        let targetJid = m.key.participant || m.key.remoteJid;
        let isSelf = true;

        if (m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.length > 0) {
            targetJid = m.message.extendedTextMessage.contextInfo.mentionedJid[0];
            isSelf = false;
        } else if (ctx.quoted) {
            targetJid = ctx.quoted.sender;
            isSelf = false;
        }

        // 👇 THE ONLY FIX: Resolve to phone number for consistent DB identity
        const rawId = await getRealJid(targetJid, sock);
        const user = getUser(rawId);
        const allUsers = getAllUsers();

        const sorted = Object.entries(allUsers)
            .map(([id, data]) => ({ id, net: (data.wallet || 0) + (data.bank || 0) }))
            .sort((a, b) => b.net - a.net);

        const rank = sorted.findIndex(u => u.id === rawId) + 1;
        const isSupreme = await isSupremeOwner(m, sock) && isSelf;

        // ─── FETCH NAME & AVATAR ───
        let ppBuffer = null;
        let displayName = rawId;

        try {
            const ppUrl = await sock.profilePictureUrl(targetJid, 'image');
            const res = await axios.get(ppUrl, { responseType: 'arraybuffer' });
            ppBuffer = Buffer.from(res.data);
        } catch (e) {
            ppBuffer = await new Promise(resolve => {
                sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 50, g: 50, b: 50 } } })
                    .png().toBuffer().then(resolve);
            });
        }

        if (isSelf && m.pushName) {
            displayName = m.pushName;
        } else if (jid.endsWith('@g.us')) {
            try {
                const metadata = await sock.groupMetadata(jid);
                const participant = metadata.participants.find(p =>
                    p.id === targetJid ||
                    p.phoneNumber === targetJid ||
                    extractRawId(p.id) === rawId ||
                    (p.phoneNumber && extractRawId(p.phoneNumber) === rawId)
                );
                if (participant) {
                    displayName = participant.notify || participant.name || rawId;
                }
            } catch (err) {}
        } else {
            try {
                const status = await sock.fetchStatus(targetJid);
                if (status && status.setAt) {}
            } catch (err) {}
        }

        const afkStatus = user.afk ? 'yes 🛑' : 'no ✅';
        const escapeSvg = (str) => String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        const walletDisplay = isSupreme ? '∞' : user.wallet.toLocaleString();
        const bankDisplay = isSupreme ? '∞' : user.bank.toLocaleString();
        const netWorth = isSupreme ? '∞' : (user.wallet + user.bank).toLocaleString();

        // ─── Stamina and entertainment bar - clamped + safe fallback ───
        const staminaVal = user.stamina ?? 100;
        const entVal = user.entertainment ?? 100;
        const staminaWidth = Math.max(0, Math.min(180, Math.floor((staminaVal / 100) * 180)));
        const entWidth = Math.max(0, Math.min(180, Math.floor((entVal / 100) * 180)));

        // ─── Inventory Row ───
        const invKeys = Object.keys(user.inventory || {});
        let inventoryMarkup = '';
        let invText = '_Empty_';

        if (invKeys.length > 0) {
            invText = invKeys.map(k => {
                const item = getItem(k);
                const count = user.inventory[k];
                return `${item ? item.name : k} (x${count})`;
            }).join(', ');

            const wrapInv = invText.length > 55 ? invText.substring(0, 55) + '...' : invText;
            inventoryMarkup = `<text x="400" y="466" font-family="Arial, sans-serif" font-size="14" fill="#e3dfbb">${escapeSvg(wrapInv)}</text>`;
        } else {
            inventoryMarkup = `<text x="400" y="466" font-family="Arial, sans-serif" font-size="14" fill="#888">_Empty_</text>`;
        }

        const svg = `
        <svg width="800" height="520" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#0a0a0a"/>
                    <stop offset="100%" stop-color="#1a1a2e"/>
                </linearGradient>
                <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stop-color="#00e5ff"/>
                    <stop offset="100%" stop-color="#9c27b0"/>
                </linearGradient>
            </defs>
            <rect width="800" height="520" rx="30" fill="url(#bg)"/>
            <rect x="5" y="5" width="790" height="510" rx="25" fill="none" stroke="url(#accent)" stroke-width="2"/>
            <circle cx="150" cy="225" r="95" fill="none" stroke="url(#accent)" stroke-width="5"/>
        </svg>
        `;

        let finalImage;
        try {
            const roundedPP = await sharp(ppBuffer)
                .resize(180, 180)
                .composite([{ input: Buffer.from('<svg><circle cx="90" cy="90" r="90"/></svg>'), blend: 'dest-in' }])
                .png()
                .toBuffer();

            const baseImage = sharp(Buffer.from(svg));

            const overlaySvg = `
            <svg width="800" height="520" xmlns="http://www.w3.org/2000/svg">
                <text x="280" y="100" font-family="Arial, sans-serif" font-size="36" font-weight="bold" fill="#ffffff">${escapeSvg(displayName)}</text>
                <text x="280" y="140" font-family="Arial, sans-serif" font-size="20" fill="#00e5ff">@${rawId}</text>
                
                <rect x="260" y="180" width="240" height="90" rx="10" fill="#111" stroke="#333" stroke-width="1"/>
                <text x="280" y="215" font-family="Arial, sans-serif" font-size="18" fill="#888">🪙 Wallet</text>
                <text x="480" y="215" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#ffd166" text-anchor="end">${walletDisplay}</text>
                <text x="280" y="250" font-family="Arial, sans-serif" font-size="18" fill="#888">🏦 Bank</text>
                <text x="480" y="250" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#06d6a0" text-anchor="end">${bankDisplay}</text>

                <rect x="520" y="180" width="240" height="90" rx="10" fill="#111" stroke="#333" stroke-width="1"/>
                <text x="540" y="215" font-family="Arial, sans-serif" font-size="18" fill="#888">🏆 Rank</text>
                <text x="740" y="215" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#ffffff" text-anchor="end">#${rank}</text>
                <text x="540" y="250" font-family="Arial, sans-serif" font-size="18" fill="#888">📊 Wins</text>
                <text x="740" y="250" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#ffffff" text-anchor="end">${user.wins}</text>

                <rect x="260" y="290" width="500" height="40" rx="10" fill="#111" stroke="#333" stroke-width="1"/>
                <text x="280" y="316" font-family="Arial, sans-serif" font-size="16" fill="#888">Status</text>
                <text x="740" y="316" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#ffffff" text-anchor="end">${afkStatus}</text>

                <rect x="260" y="340" width="500" height="40" rx="10" fill="#111" stroke="#333" stroke-width="1"/>
                <text x="280" y="366" font-family="Arial, sans-serif" font-size="16" fill="#888">⚡ Stamina</text>
                <rect x="420" y="355" width="180" height="10" rx="5" fill="#333"/>
                <rect x="420" y="355" width="${staminaWidth}" height="10" rx="5" fill="#ff6b6b"/>
                <text x="620" y="366" font-family="Arial, sans-serif" font-size="14" fill="#ffffff">${staminaVal}%</text>

                <rect x="260" y="390" width="500" height="40" rx="10" fill="#111" stroke="#333" stroke-width="1"/>
                <text x="280" y="416" font-family="Arial, sans-serif" font-size="16" fill="#888">🎮 Entertainment</text>
                <rect x="420" y="405" width="180" height="10" rx="5" fill="#333"/>
                <rect x="420" y="405" width="${entWidth}" height="10" rx="5" fill="#4ecdc4"/>
                <text x="620" y="416" font-family="Arial, sans-serif" font-size="14" fill="#ffffff">${entVal}%</text>

                <rect x="260" y="440" width="500" height="40" rx="10" fill="#111" stroke="#333" stroke-width="1"/>
                <text x="280" y="466" font-family="Arial, sans-serif" font-size="16" fill="#888">🎒 Inventory</text>
                ${inventoryMarkup}

                <text x="400" y="505" font-family="Arial, sans-serif" font-size="14" fill="#555" text-anchor="middle">QUEEN XAVENA · ECONOMY SYSTEM</text>
            </svg>
            `;

            finalImage = await baseImage
                .composite([
                    { input: roundedPP, top: 135, left: 60 },
                    { input: Buffer.from(overlaySvg), top: 0, left: 0 }
                ])
                .png()
                .toBuffer();

        } catch (e) {
            return ctx.reply(`❌ Error generating profile card: ${e.message}`);
        }

        await sock.sendMessage(jid, {
            image: finalImage,
            caption: `🪪 *Profile:* ${displayName}\n💰 *Net Worth:* ${netWorth} coins\n\n_Use \`${prefix}daily\` to earn coins!_`
        }, { quoted: m });
    }
};