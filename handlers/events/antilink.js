import { getGroupFeature } from '../features.js';
import { isBotAdmin, isSenderAdmin } from '../../lib/utils.js';
import { addWarn, resetWarns } from '../warns.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FEATURES_FILE = path.join(__dirname, '..', '..', 'database', 'features.json');

// Helper to load the whitelist
function getWhitelist() {
    try {
        const data = JSON.parse(fs.readFileSync(FEATURES_FILE, 'utf-8'));
        return data.global?.antilink_whitelist || [];
    } catch { return []; }
}

export default function(sock) {
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify' || !Array.isArray(messages)) return;

        for (const m of messages) {
            if (!m?.message || !m.key.remoteJid.endsWith('@g.us') || m.key.fromMe) continue;

            const mode = getGroupFeature(m.key.remoteJid, 'antilink');
            if (!mode || mode === 'off') continue;

            // Extract text
            const msgType = Object.keys(m.message)[0];
            const text = m.message.conversation 
                || m.message.extendedTextMessage?.text 
                || m.message.imageMessage?.caption 
                || m.message.videoMessage?.caption 
                || '';

            if (!text) continue;

            // Find all links in the message
            const linkRegex = /(https?:\/\/[^\s]+|www\.[^\s]+|[a-zA-Z0-9-]+\.(com|net|org|info|io|gov|edu|co|me|ng|xyz)(\/[^\s]*)?)/gi;
            const foundLinks = text.match(linkRegex);
            if (!foundLinks) continue;

            // Check if ALL links are whitelisted
            const whitelist = getWhitelist();
            let isViolation = false;

            for (const link of foundLinks) {
                const isExempt = whitelist.some(domain => link.toLowerCase().includes(domain.toLowerCase()));
                if (!isExempt) {
                    isViolation = true;
                    break; // If at least one link isn't exempt, it's a violation
                }
            }

            if (!isViolation) continue;

            try {
                const isBot = await isBotAdmin(sock, m.key.remoteJid);
                if (!isBot) continue; 

                const isAdmin = await isSenderAdmin(sock, m.key.remoteJid, m.key.participant);
                if (isAdmin) continue; 

                // Delete the message
                await sock.sendMessage(m.key.remoteJid, { delete: m.key });

                if (mode === 'warn') {
                    const warns = addWarn(m.key.remoteJid, m.key.participant);
                    if (warns >= 3) {
                        await sock.sendMessage(m.key.remoteJid, { text: `🚫 @${m.key.participant.split('@')[0]} has been removed (3/3 warnings for sending links).`, mentions: [m.key.participant] });
                        await sock.groupParticipantsUpdate(m.key.remoteJid, [m.key.participant], 'remove');
                        resetWarns(m.key.remoteJid, m.key.participant);
                    } else {
                        await sock.sendMessage(m.key.remoteJid, { text: `⚠️ *Anti-Link Warning*\n@${m.key.participant.split('@')[0]} links are not allowed here (${warns}/3).`, mentions: [m.key.participant] });
                    }
                } else if (mode === 'kick') {
                    await sock.sendMessage(m.key.remoteJid, { text: `🚫 @${m.key.participant.split('@')[0]} has been removed for sending a link.`, mentions: [m.key.participant] });
                    await sock.groupParticipantsUpdate(m.key.remoteJid, [m.key.participant], 'remove');
                }
            } catch (err) {
                console.error('Antilink error:', err?.message || err);
            }
        }
    });
}