import { getGroupFeature } from '../features.js';
import { isBotAdmin, isSenderAdmin } from '../../lib/utils.js';
import { delay } from '@itsliaaa/baileys';

export default function(sock) {
    sock.ev.on('messages.update', async (updates) => {
        for (const update of updates) {
            try {
                const m = update.update;
                if (!m?.message || !m.key.remoteJid.endsWith('@g.us')) continue;
                
                // Detect if the message was edited
                const protocolMsg = m.message.protocolMessage;
                if (!protocolMsg || protocolMsg.type !== 14) continue; // Type 14 = MESSAGE_EDIT

                const mode = getGroupFeature(m.key.remoteJid, 'antiedit');
                if (!mode || mode === 'off') continue;

                const isBot = await isBotAdmin(sock, m.key.remoteJid);
                const isAdmin = await isSenderAdmin(sock, m.key.remoteJid, m.key.participant);
                if (!isBot || isAdmin) continue;

                // You can't delete an edit, but you can delete the original message
                await sock.sendMessage(m.key.remoteJid, { 
                    delete: { remoteJid: m.key.remoteJid, fromMe: false, id: protocolMsg.key.id, participant: m.key.participant } 
                });
                
                if (mode === 'kick') {
                    await delay(500);
                    await sock.sendMessage(m.key.remoteJid, { text: `🚫 @${m.key.participant.split('@')[0]} kicked for editing messages.`, mentions: [m.key.participant] });
                    await sock.groupParticipantsUpdate(m.key.remoteJid, [m.key.participant], 'remove');
                }
            } catch (err) {}
        }
    });
}