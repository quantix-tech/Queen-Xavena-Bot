import { getGroupFeature, getGlobalFeature } from '../features.js';
import {
    getGroupMetadata,
    isBotAdmin,
    isSenderAdmin,
    extractRawId,
    isOwner,
    isSudo
} from '../../lib/utils.js';
import { detectBug, commandAttack, stripQuotedDeep } from '../../lib/antibug.js';
import { addWarn, resetWarns } from '../warns.js';
import { delay } from '@itsliaaa/baileys';

// In-memory follow-up quarantine — cleared on bot restart.
// Bug attacks often probe (send a command) then wait, then send the actual payload.
const pendingNextMessage = new Map();
const QUARANTINE_TTL_MS = 5 * 60 * 1000;

function quarantineKey(jid, senderJid) {
    return `${jid}:${extractRawId(senderJid)}`;
}

function setQuarantine(jid, senderJid) {
    const key = quarantineKey(jid, senderJid);
    pendingNextMessage.set(key, Date.now());
    setTimeout(() => pendingNextMessage.delete(key), QUARANTINE_TTL_MS);
}

function isQuarantined(jid, senderJid) {
    const key = quarantineKey(jid, senderJid);
    const at = pendingNextMessage.get(key);
    if (!at) return false;
    if (Date.now() - at > QUARANTINE_TTL_MS) {
        pendingNextMessage.delete(key);
        return false;
    }
    return true;
}

function clearQuarantine(jid, senderJid) {
    pendingNextMessage.delete(quarantineKey(jid, senderJid));
}

function normalizeAction(value) {
    if (value === false || value === null || value === undefined) return 'off';
    if (value === true) return 'delete'; // legacy boolean
    const s = String(value).toLowerCase();
    if (['off', 'delete', 'warn', 'kick'].includes(s)) return s;
    return 'off';
}

function getGroupAction(jid) {
    return normalizeAction(getGroupFeature(jid, 'antibug'));
}

function getDmAction() {
    const f = getGlobalFeature('antibug_dm');
    // Original DM default was enabled with 'delete' — match that.
    if (f === false || f === undefined || f === null) return 'delete';
    if (f === true) return 'delete';
    return normalizeAction(f);
}

function extractText(m) {
    return String(
        m.message?.conversation
        || m.message?.extendedTextMessage?.text
        || m.message?.imageMessage?.caption
        || m.message?.videoMessage?.caption
        || ''
    );
}

export default function (sock) {
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify' || !Array.isArray(messages)) return;
        for (const m of messages) {
            try {
                await handleMessage(sock, m);
            } catch (err) {
                console.error('[antibug]', err?.message || err);
            }
        }
    });
}

async function handleMessage(sock, m) {
    if (!m?.message || !m.key?.remoteJid) return;
    if (m.key.fromMe) return; // Skip bot's own messages

    const jid = m.key.remoteJid;
    if (jid === 'status@broadcast' || jid.endsWith('@broadcast')) return;
    if (m.message.reactionMessage) return;

    const isGroup = jid.endsWith('@g.us');
    const action = isGroup ? getGroupAction(jid) : getDmAction();
    if (action === 'off') return;

    const senderJid = m.key.participant || m.key.remoteJid;
    const senderId = extractRawId(senderJid);
    const botId = extractRawId(sock.user.id);

    if (senderId === botId) return;

    // Skip admins / owners / sudos
    let metadata = null;
    let isBotAdm = false;

    if (isGroup) {
        try {
            metadata = await getGroupMetadata(sock, jid);
        } catch (e) {
            return; // Can't fetch — don't risk false positives
        }
        try {
            if (await isSenderAdmin(sock, jid, senderJid, metadata)) return;
        } catch (e) {}
    }

    try {
        if (await isOwner(m, sock) || await isSudo(m, sock)) return;
    } catch (e) {}

    // Detection
    const payload = stripQuotedDeep(m.message);
    const text = extractText(m);
    const quarantined = isQuarantined(jid, senderJid);

    const finding = detectBug(payload)
        || commandAttack(text)
        || (quarantined ? { score: 6, reasons: ['quarantined follow-up after bug command'] } : null);

    if (!finding) return;

    if (quarantined) clearQuarantine(jid, senderJid);

    console.log(`[antibug] Detected in ${jid} from ${senderId}: score=${finding.score} reasons=${finding.reasons.join(', ')}`);

    // Try to delete (only possible if bot is admin in a group)
    let deleted = false;
    if (isGroup) {
        try {
            isBotAdm = await isBotAdmin(sock, jid, metadata);
        } catch (e) {}
        if (isBotAdm) {
            try {
                await sock.sendMessage(jid, { delete: m.key });
                deleted = true;
            } catch (e) {
                console.log('[antibug] delete failed:', e.message);
            }
        }
    }

    // Send warning notice if action isn't a plain silent delete (or delete failed)
    if (action !== 'delete' || !deleted) {
        const label = deleted ? 'removed' : 'flagged';
        const reason = finding.reasons[0] || 'suspicious payload';
        try {
            if (isGroup) {
                await sock.sendMessage(jid, {
                    text: `🚫 *Anti-Bug Alert*\n\n@${senderId} — malicious payload ${label}.\n\n_Reason: ${reason}_`,
                    mentions: [senderJid]
                }, { quoted: m });
            } else {
                await sock.sendMessage(jid, {
                    text: `🚫 *Anti-Bug Alert*\n\nMalicious payload ${label}.\n\n_Reason: ${reason}_`
                }, { quoted: m });
            }
        } catch (e) {}
    }

    // Kick / warn handling (group only)
    if (isGroup && isBotAdm) {
        if (action === 'kick') {
            await delay(500);
            try {
                await sock.groupParticipantsUpdate(jid, [senderJid], 'remove');
            } catch (e) {
                console.log('[antibug] kick failed:', e.message);
            }
        } else if (action === 'warn') {
            const warns = addWarn(jid, m.key.participant);
            if (warns >= 3) {
                resetWarns(jid, m.key.participant);
                await delay(500);
                try {
                    await sock.sendMessage(jid, {
                        text: `🚫 @${senderId} has been removed (3/3 warnings for malicious payloads).`,
                        mentions: [senderJid]
                    });
                    await sock.groupParticipantsUpdate(jid, [senderJid], 'remove');
                } catch (e) {}
            }
        }
    }

    // Set quarantine for command attacks — intercept sender's next message
    if (finding.command) {
        setQuarantine(jid, senderJid);
    }
}