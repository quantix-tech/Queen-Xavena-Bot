import { getGroupFeature } from '../features.js';
import { isBotAdmin, isSenderAdmin } from '../../lib/utils.js';
import { getStored } from '../../lib/vvstore.js';
import { extractText } from '../../lib/message.js';

export default function(sock) {
    sock.ev.on('messages.update', async (updates) => {
        for (const update of updates) {
            try {
                const m = update.update;
                if (!m?.message || !m.key.remoteJid.endsWith('@g.us')) continue;

                // Detect if the message was edited (Type 14 = MESSAGE_EDIT)
                const protocolMsg = m.message.protocolMessage;
                if (!protocolMsg || protocolMsg.type !== 14) continue;

                const mode = getGroupFeature(m.key.remoteJid, 'antiedit');
                if (!mode || mode === 'off') continue;

                const isBot = await isBotAdmin(sock, m.key.remoteJid);
                const isAdmin = await isSenderAdmin(sock, m.key.remoteJid, m.key.participant);
                if (!isBot || isAdmin) continue;

                // 1. Get the ID of the original message that was edited
                const originalMsgId = protocolMsg.key.id;

                // 2. Fetch the original message from our store
                const storedMessage = getStored({ id: originalMsgId, remoteJid: m.key.remoteJid });
                let originalText = '';
                
                if (storedMessage) {
                    // Extract the text from the stored message payload
                    originalText = extractText(storedMessage);
                }

                // 3. Delete the edited message (it's the protocol message itself)
                try {
                    await sock.sendMessage(m.key.remoteJid, { 
                        delete: { remoteJid: m.key.remoteJid, fromMe: false, id: protocolMsg.key.id, participant: m.key.participant } 
                    });
                } catch (e) {}

                // 4. Send the original text back
                if (originalText) {
                    await sock.sendMessage(m.key.remoteJid, {
                        text: `✏️ *Message Edited!*\n\n*Original Message by* @${m.key.participant.split('@')[0]}:\n\n> ${originalText}`,
                        mentions: [m.key.participant]
                    });
                } else {
                    // Fallback if the text wasn't saved in the store
                    await sock.sendMessage(m.key.remoteJid, {
                        text: `✏️ @${m.key.participant.split('@')[0]} just edited a message, but the original text wasn't in my cache.`,
                        mentions: [m.key.participant]
                    });
                }

                // 5. Kick if mode is 'kick'
                if (mode === 'kick') {
                    await new Promise(r => setTimeout(r, 500)); // Small delay
                    await sock.sendMessage(m.key.remoteJid, {
                        text: `🚫 @${m.key.participant.split('@')[0]} has been removed for editing messages.`,
                        mentions: [m.key.participant]
                    });
                    await sock.groupParticipantsUpdate(m.key.remoteJid, [m.key.participant], 'remove');
                }
            } catch (err) {
                console.error('[antiedit]', err?.message || err);
            }
        }
    });
}