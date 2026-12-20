const BOT_MARKERS = [
    '$repeat(',
    'nativeflowmessage.buttons',
    'blokswidget',
    'messageparamsjson'
];

const BUG_COMMANDS = /^(?:[.!/#])?(?:killgc|killgroup|crash(?:gc|group)?|crasher|bug(?:gc|group)?|nukegc|bombgc|laggc|freezegc)(?:\s|$)/i;

export function inspectBugPayload(value, state = { score: 0, reasons: [], bytes: 0 }, seen = new WeakSet()) {
    if (!value || typeof value !== 'object' || seen.has(value)) return state;
    // Skip binary data — Buffers have thousands of "entries" and we don't want to iterate them
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) return state;
    seen.add(value);

    for (const [key, child] of Object.entries(value)) {
        const lower = key.toLowerCase();
        if (typeof child === 'string') {
            state.bytes += Buffer.byteLength(child, 'utf8');
            const normalized = child.toLowerCase();
            if (normalized.includes('$repeat(')) {
                state.score += 5;
                state.reasons.push('repeat-expansion marker');
            }
            if (child.length > 16000) {
                state.score += 5;
                state.reasons.push(`oversized ${key}`);
            }
            if ((lower.includes('button') || lower.includes('widget') || lower.includes('paramsjson')) && child.length > 1000) {
                state.score += 3;
                state.reasons.push(`oversized interactive ${key}`);
            }
            const controls = (child.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g) || []).length;
            if (controls > 32) {
                state.score += 4;
                state.reasons.push('excessive control characters');
            }
        } else if (typeof child === 'number') {
            if ((lower === 'nonjidmentions' || lower === 'nonjidmentioncount') && child > 50) {
                state.score += 4;
                state.reasons.push('excessive non-JID mentions');
            }
            if ((lower === 'expiration_time' || lower === 'expirationtime') && child < 0) {
                state.score += 2;
                state.reasons.push('invalid expiration value');
            }
        } else if (child && typeof child === 'object' && !Buffer.isBuffer(child) && !(child instanceof Uint8Array)) {
            if (lower === 'buttons' && !Array.isArray(child)) {
                state.score += 4;
                state.reasons.push('malformed buttons field');
            }
            inspectBugPayload(child, state, seen);
        }
    }
    if (state.bytes > 100000) state.score += 5;
    return state;
}

export function detectBug(value) {
    const result = inspectBugPayload(value);
    const flat = (() => { try { return JSON.stringify(value).toLowerCase(); } catch { return ''; } })();
    const markerHits = BOT_MARKERS.filter(marker => flat.includes(marker)).length;
    result.score += markerHits * 2;
    result.reasons = [...new Set(result.reasons)];
    return result.score >= 5 ? result : null;
}

export function commandAttack(text) {
    if (!text || !BUG_COMMANDS.test(text)) return null;
    return {
        score: 10,
        reasons: ['malicious bug command attempt'],
        command: text.split(/\s+/)[0]
    };
}

// Removes quotedMessage from contextInfo trees before inspection —
// otherwise replying to a bug message would falsely trigger detection.
export function stripQuotedDeep(value, seen = new WeakSet()) {
    if (!value || typeof value !== 'object' || seen.has(value)) return value;
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value;
    seen.add(value);
    if (Array.isArray(value)) return value.map(v => stripQuotedDeep(v, seen));
    const result = {};
    for (const [k, v] of Object.entries(value)) {
        if (k === 'quotedMessage') continue;
        if (v && typeof v === 'object' && !Buffer.isBuffer(v) && !(v instanceof Uint8Array)) {
            result[k] = stripQuotedDeep(v, seen);
        } else {
            result[k] = v;
        }
    }
    return result;
}