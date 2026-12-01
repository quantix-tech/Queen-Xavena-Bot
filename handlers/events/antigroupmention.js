import { getGroupFeature } from '../features.js';
import { isBotAdmin, isSenderAdmin } from '../../lib/utils.js';
import { delay } from '@itsliaaa/baileys';

export default function(sock) {
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify' || !Array.isArray(messages)) return;

        for (const m of messages) {
            try {
                if (!m?.message || !m.key.remoteJid.endsWith('@g.us') || m.key.fromMe) continue;

                const mode = getGroupFeature(m.key.remoteJid, 'antigroupmention');
                if (!mode || mode === 'off') continue;

                // Check if it's a status (group status) that mentioned the group
                const msgType = Object.keys(m.message)[0];
                const contextInfo = m.message[msgType]?.contextInfo;

                if (!contextInfo) continue;

                // WhatsApp uses 'groupMentions' for status mentions
                const hasGroupMention = contextInfo.groupMentions && contextInfo.groupMentions.length > 0;

                // Alternatively, checks for isGroupStatus
                const isGroupStatus = contextInfo.isGroupStatus === true;

                if (!hasGroupMention && !isGroupStatus) continue;

                const isBot = await isBotAdmin(sock, m.key.remoteJid);
                if (!isBot) continue;

                const isAdmin = await isSenderAdmin(sock, m.key.remoteJid, m.key.participant);
                if (isAdmin) continue;

                // ─── THE DELETE ───
                try {
                    await sock.sendMessage(m.key.remoteJid, { delete: m.key });
                    console.log(`[antigroupmention] Deleted status from ${m.key.participant}`);
                } catch (delErr) {
                    console.error('[antigroupmention] Delete failed:', delErr.message);
                }

                // ─── THE KICK ───
                if (mode === 'kick') {
                    await delay(500); // Small delay to ensure deletion processes first

                    await sock.sendMessage(m.key.remoteJid, {
                        text: `🚫 @${m.key.participant.split('@')[0]} has been removed for mentioning the group in a status.`,
                        mentions: [m.key.participant]
                    });

                    await sock.groupParticipantsUpdate(m.key.remoteJid, [m.key.participant], 'remove');
                }
            } catch (err) {
                console.error('AntiGroupMention error:', err);
            }
        }
    });
}