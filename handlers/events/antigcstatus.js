import { getGroupFeature } from '../features.js';
import { isBotAdmin, isSenderAdmin } from '../../lib/utils.js';
import { delay } from '@itsliaaa/baileys';

// Robust detection for group statuses
function isGroupStatus(m) {
    if (!m?.message) return false;

    // Check for the specific wrappers
    if (m.message.groupStatusMessage) return true;
    if (m.message.groupStatusMessageV2) return true;
    
    // Fallback: check the message context
    const type = Object.keys(m.message)[0];
    if (type && m.message[type]?.contextInfo?.isGroupStatus) return true;

    return false;
}

export default function (sock) {
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        if (!Array.isArray(messages)) return;

        for (const m of messages) {
            try {
                if (!m?.message || !m.key?.remoteJid) continue;
                if (!m.key.remoteJid.endsWith('@g.us')) continue;
                if (m.key.fromMe) continue;

                const mode = getGroupFeature(m.key.remoteJid, 'antigcstatus');
                if (!mode || mode === 'off') continue;

                if (!isGroupStatus(m)) continue;

                const isBot = await isBotAdmin(sock, m.key.remoteJid);
                if (!isBot) {
                    console.log('[antigcstatus] Ignored: bot is not admin.');
                    continue;
                }

                const isAdmin = await isSenderAdmin(sock, m.key.remoteJid, m.key.participant);
                if (isAdmin) {
                    console.log('[antigcstatus] Ignored: sender is an admin.');
                    continue;
                }

                // ─── THE DELETE ───
                try {
                    await sock.sendMessage(m.key.remoteJid, { delete: m.key });
                    console.log(`[antigcstatus] Deleted status from ${m.key.participant}`);
                } catch (delErr) {
                    console.error('[antigcstatus] Delete failed:', delErr.message);
                }

                // ─── THE KICK ───
                if (mode === 'kick' || mode === true) {
                    await delay(500); // Small delay to ensure deletion processes first
                    
                    await sock.sendMessage(m.key.remoteJid, {
                        text: `🚫 @${m.key.participant.split('@')[0]} has been removed for posting a group status.`,
                        mentions: [m.key.participant]
                    });
                    
                    await sock.groupParticipantsUpdate(m.key.remoteJid, [m.key.participant], 'remove');
                }
            } catch (err) {
                console.error('[antigcstatus]', err?.message || err);
            }
        }
    });
}