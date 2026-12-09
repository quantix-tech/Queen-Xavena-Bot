import { getPrefix } from '../../lib/config.js';
import { getGroupMetadata, isBotAdmin, isOwner, extractRawId } from '../../lib/utils.js';
import sharp from 'sharp';

const NEW_GROUP_NAME = 'XAVENA\'S DOMAIN';
const NEW_GROUP_DESC = 'This group has been claimed. Obey the Queen.';

export default {
    command: 'hijack',
    aliases: [],
    description: 'Take over a group: demote admins, rename, mute, and change image',
    category: 'Group',
    ownerOnly: true,
    usage: 'hijack',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;

        if (!jid.endsWith('@g.us')) {
            return ctx.reply('❌ This command only works in groups.');
        }

        if (!(await isOwner(m, sock))) {
            return ctx.reply('🔒 *Owner Only*\n\nOnly the bot owner can use this command.');
        }

        if (!(await isBotAdmin(sock, jid))) {
            return ctx.reply('❌ *Bot Not Admin*\n\nI need to be an admin to hijack this group.');
        }

        const hijackMsg = await sock.sendMessage(jid, {
            text: `👑 *HIJACKING...*\n\n📋 Analyzing group structure...`
        }, { quoted: m });

        await ctx.react('👑');

        let demotedCount = 0;

        // ─── STAGE 1: Demote Admins ───
        try {
            const metadata = await getGroupMetadata(sock, jid);
            
            // 👇 GET BOTH BOT ID FORMS (Phone + LID)
            const botId = extractRawId(sock.user.id);
            const botLid = sock.user.lid ? extractRawId(sock.user.lid) : null;
            
            let superAdminJid = null;
            const adminsToDemote = [];

            for (const p of metadata.participants) {
                // 👇 CROSS-CHECK ALL ID FORMS TO PROTECT THE BOT
                const pId = extractRawId(p.id);
                const pPhone = p.phoneNumber ? extractRawId(p.phoneNumber) : null;
                const pLid = p.lid ? extractRawId(p.lid) : null;

                const isBot = (pId === botId || (botLid && pId === botLid)) ||
                              (pPhone === botId || (botLid && pPhone === botLid)) ||
                              (pLid === botId || (botLid && pLid === botLid));

                if (isBot) {
                    console.log('[hijack] Skipping bot participant:', p.id);
                    continue; // Never demote the bot
                }

                if (p.admin === 'superadmin') {
                    superAdminJid = p.id;
                } else if (p.admin === 'admin') {
                    adminsToDemote.push(p.id);
                }
            }

            // Try to demote the superadmin (Group Creator) first
            if (superAdminJid) {
                try {
                    await sock.groupParticipantsUpdate(jid, [superAdminJid], 'demote');
                } catch (err) {
                    console.log('[hijack] WhatsApp blocked demoting the Group Creator, moving on...');
                }
            }

            // Demote all regular admins
            if (adminsToDemote.length > 0) {
                const BATCH_SIZE = 50;
                for (let i = 0; i < adminsToDemote.length; i += BATCH_SIZE) {
                    const batch = adminsToDemote.slice(i, i + BATCH_SIZE);
                    try {
                        await sock.groupParticipantsUpdate(jid, batch, 'demote');
                        demotedCount += batch.length;
                    } catch (err) {
                        console.error('[hijack] Demote batch failed:', err.message);
                    }
                    if (i + BATCH_SIZE < adminsToDemote.length) {
                        await new Promise(r => setTimeout(r, 1500));
                    }
                }
            }

            await sock.sendMessage(jid, {
                text: `👑 *HIJACKING...*\n\n✅ ${demotedCount} admin(s) demoted\n📝 Preparing to rename group...`,
                edit: hijackMsg.key
            });
        } catch (err) {
            console.error('[hijack] Demote stage failed:', err.message);
        }

        await new Promise(r => setTimeout(r, 1000));

        // ─── STAGE 2: Change group name ───
        try {
            await sock.groupUpdateSubject(jid, NEW_GROUP_NAME);
            await sock.sendMessage(jid, {
                text: `👑 *HIJACKING...*\n\n✅ ${demotedCount} admin(s) demoted\n✅ Group renamed to "${NEW_GROUP_NAME}"\n📝 Updating description...`,
                edit: hijackMsg.key
            });
        } catch (err) {
            console.error('[hijack] Name change failed:', err.message);
        }

        await new Promise(r => setTimeout(r, 1000));

        // ─── STAGE 3: Change description ───
        try {
            await sock.groupUpdateDescription(jid, NEW_GROUP_DESC);
            await sock.sendMessage(jid, {
                text: `👑 *HIJACKING...*\n\n✅ ${demotedCount} admin(s) demoted\n✅ Renamed to "${NEW_GROUP_NAME}"\n✅ Description updated\n🖼️ Replacing group picture...`,
                edit: hijackMsg.key
            });
        } catch (err) {
            console.error('[hijack] Description change failed:', err.message);
        }

        await new Promise(r => setTimeout(r, 1000));

        // ─── STAGE 4: Change group picture ───
        try {
            const bannerSvg = `
            <svg width="640" height="640" xmlns="http://www.w3.org/2000/svg">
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
                <rect width="640" height="640" fill="url(#bg)"/>
                <rect x="10" y="10" width="620" height="620" rx="40" fill="none" stroke="url(#accent)" stroke-width="4"/>
                <circle cx="320" cy="240" r="100" fill="none" stroke="url(#accent)" stroke-width="5"/>
                <text x="320" y="290" font-family="Arial, sans-serif" font-size="120" text-anchor="middle" fill="#ffd166">👑</text>
                <text x="320" y="420" font-family="Arial Black, sans-serif" font-size="36" font-weight="900" fill="#ffffff" text-anchor="middle">CLAIMED</text>
                <text x="320" y="470" font-family="Arial, sans-serif" font-size="20" fill="#00e5ff" text-anchor="middle">BY QUEEN XAVENA</text>
                <text x="320" y="560" font-family="Arial, sans-serif" font-size="16" fill="#666" text-anchor="middle">OBEY THE QUEEN</text>
            </svg>`;
            
            const bannerBuffer = await sharp(Buffer.from(bannerSvg)).png().toBuffer();
            await sock.updateProfilePicture(jid, bannerBuffer);

            await sock.sendMessage(jid, {
                text: `👑 *HIJACKING...*\n\n✅ ${demotedCount} admin(s) demoted\n✅ Renamed to "${NEW_GROUP_NAME}"\n✅ Description updated\n✅ Picture replaced\n🔇 Muting the group...`,
                edit: hijackMsg.key
            });
        } catch (err) {
            console.error('[hijack] Picture change failed:', err.message);
        }

        await new Promise(r => setTimeout(r, 1000));

        // ─── STAGE 5: Mute the group ───
        try {
            await sock.groupSettingUpdate(jid, 'announcement');
            await new Promise(r => setTimeout(r, 500));
        } catch (err) {
            console.error('[hijack] Mute failed:', err.message);
        }

        // ─── FINAL MESSAGE ───
        await sock.sendMessage(jid, {
            text: `👑 *HIJACK COMPLETE!*\n\n` +
                  `━━━━━━━━━━━━━━━━━━━━\n` +
                  `✅ *Admins demoted:* ${demotedCount}\n` +
                  `✅ *New name:* ${NEW_GROUP_NAME}\n` +
                  `✅ *New description:* ${NEW_GROUP_DESC}\n` +
                  `✅ *Picture replaced*\n` +
                  `✅ *Group muted*\n` +
                  `━━━━━━━━━━━━━━━━━━━━\n\n` +
                  `_This group belongs to the Queen now._\n\n` +
                  `> 👑 Queen Xavena · Supreme Commander`,
            edit: hijackMsg.key
        });

        await ctx.react('👑');
    }
};