import { getGroupFeature } from '../features.js';
import { isBotAdmin, isSenderAdmin } from '../../lib/utils.js';
import { delay } from '@itsliaaa/baileys';

export default function(sock) {
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify' || !Array.isArray(messages)) return;
        for (const m of messages) {
            try {
                if (!m?.message || !m.key.remoteJid.endsWith('@g.us') || m.key.fromMe) continue;
                const mode = getGroupFeature(m.key.remoteJid, 'antireaction');
                if (!mode || mode === 'off') continue;
                
                if (!m.message.reactionMessage) continue;
                
                const isBot = await isBotAdmin(sock, m.key.remoteJid);
                const isAdmin = await isSenderAdmin(sock, m.key.remoteJid, m.key.participant);
                if (!isBot || isAdmin) continue;

                // Remove the reaction
                await sock.sendMessage(m.key.remoteJid, { react: { text: "", key: m.message.reactionMessage.key } });
                
                if (mode === 'kick') {
                    await delay(500);
                    await sock.sendMessage(m.key.remoteJid, { text: `🚫 @${m.key.participant.split('@')[0]} kicked for reacting.`, mentions: [m.key.participant] });
                    await sock.groupParticipantsUpdate(m.key.remoteJid, [m.key.participant], 'remove');
                }
            } catch (err) {}
        }
    });
}