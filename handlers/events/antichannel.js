import { getGroupFeature } from '../features.js';
import { isBotAdmin, isSenderAdmin } from '../../lib/utils.js';
import { delay } from '@itsliaaa/baileys';

export default function(sock) {
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify' || !Array.isArray(messages)) return;

        for (const m of messages) {
            try {
                if (!m?.message || !m.key.remoteJid.endsWith('@g.us') || m.key.fromMe) continue;

                const mode = getGroupFeature(m.key.remoteJid, 'antichannel');
                if (!mode || mode === 'off') continue;

                // Detect forwarded channel messages
                const msgType = Object.keys(m.message)[0];
                const contextInfo = m.message[msgType]?.contextInfo;
                
                // Check if the message is forwarded from a newsletter/channel
                const isChannelMessage = contextInfo?.forwardedNewsletterMessageInfo?.newsletterJid?.endsWith('@newsletter');
                
                // Also check if the JID itself is a newsletter (for direct channel shares)
                const isDirectChannel = m.key.remoteJid.endsWith('@newsletter');

                if (!isChannelMessage && !isDirectChannel) continue;

                const isBot = await isBotAdmin(sock, m.key.remoteJid);
                if (!isBot) continue;

                const isAdmin = await isSenderAdmin(sock, m.key.remoteJid, m.key.participant);
                if (isAdmin) continue;

                // Delete the channel message
                try {
                    await sock.sendMessage(m.key.remoteJid, { delete: m.key });
                    console.log(`[antichannel] Deleted channel forward from ${m.key.participant}`);
                } catch (delErr) {
                    console.error('[antichannel] Delete failed:', delErr.message);
                }

                // Kick if mode is 'kick'
                if (mode === 'kick') {
                    await delay(500);
                    await sock.sendMessage(m.key.remoteJid, {
                        text: `🚫 @${m.key.participant.split('@')[0]} has been removed for sharing a WhatsApp Channel update.`,
                        mentions: [m.key.participant]
                    });
                    await sock.groupParticipantsUpdate(m.key.remoteJid, [m.key.participant], 'remove');
                }
            } catch (err) {
                console.error('[antichannel]', err?.message || err);
            }
        }
    });
}