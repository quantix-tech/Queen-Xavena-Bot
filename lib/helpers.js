export function getTargetJid(m, args) {
    // 1. Check for mentions
    const mentioned = m.message?.extendedTextMessage?.contextInfo?.mentionedJid;
    if (mentioned && mentioned.length > 0) return mentioned[0];

    // 2. Check if they replied to someone
    const participant = m.message?.extendedTextMessage?.contextInfo?.participant;
    if (participant) return participant;

    // 3. Check if they typed a number
    if (args[0] && /^\d+$/.test(args[0])) {
        return args[0] + '@s.whatsapp.net';
    }

    return null;
}