import 'dotenv/config';
import pino from 'pino';
import fs from 'fs';
import path from 'path';
import chalk from 'chalk';
import { fileURLToPath } from 'url';
import {
    makeWASocket, useMultiFileAuthState, Browsers, 
    DisconnectReason, fetchLatestBaileysVersion, delay,
    downloadMediaMessage, proto 
} from '@itsliaaa/baileys';

import { 
    getPrefix, getBotName, getAiTag, getChatbotMode, getNlpMode, 
    load as loadConfig, getMode, getStealthMode, getOwnerTag, getAnticall
} from './lib/config.js';
import { getChatbotResponse, parseCommandIntent, saveChatMemory } from './lib/ai.js';
import { buildContext } from './lib/message.js';
import { canUse, getRealJid, extractRawId, isOwner, isSudo } from './lib/utils.js';
import { loadPlugins } from './lib/loader.js';
import { loadSession, SESSION_DIR } from './lib/session-loader.js';
import { isBanned } from './handlers/bans.js';
import { getStickerHash, getBoundCommand } from './handlers/stickers.js';
import { isShadowbanned } from './handlers/shadowban.js';
import { addToCache } from './handlers/cache.js';
import { getStored } from './lib/vvstore.js';
import { installPatch } from './lib/audioSticker.js';

// Apply the audio sticker patch immediately
installPatch(proto);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EVENTS_DIR = path.join(__dirname, 'handlers', 'events');

const logger = pino({ level: process.env.LOG_LEVEL || 'silent' });

let sock = null;
let pluginMap = null;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 10;
const BASE_BACKOFF_MS = 5000;
const MAX_BACKOFF_MS  = 30000;
const sentMessageIds = new Set();

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const log = (msg) => console.log(msg);
const success = (msg) => console.log(chalk.green(`  ✔ `) + chalk.gray(msg));
const info = (msg) => console.log(chalk.blue(`  ℹ `) + chalk.gray(msg));
const error = (msg) => console.log(chalk.red(`  ✖ `) + chalk.white(msg));

async function start() {
    log(chalk.cyan(`
  ██████  ██    ██ ███████ ███████ ███    ██ 
 ██    ██ ██    ██ ██      ██      ████   ██ 
 ██    ██ ██    ██ █████   █████   ██ ██  ██ 
 ██ ▄▄ ██ ██    ██ ██      ██      ██  ██ ██ 
  ██████   ██████  ███████ ███████ ██   ████ 
     ▀▀        X A V E N A  B O T
    `));
    log(chalk.gray(`  ─────────────────────────────────────────────\n`));
    info('Checking session...');
    await sleep(500);
    await loadSession(); 
    success('Session ID confirmed & loaded.');
    await sleep(500);
    info('Loading configuration...');
    await sleep(300);
    loadConfig();

    // ─── RESTART FLAG CHECK (fixed) ───
    const restartFlag = path.join(__dirname, 'restart.txt');
    if (fs.existsSync(restartFlag)) {
        try {
            const chatJid = fs.readFileSync(restartFlag, 'utf-8').trim();
            if (chatJid) {
                // Store the flag globally so handleConnectionUpdate can fire it
                global.__pendingRestartNotification = chatJid;
                console.log(`[update] Restart notification queued for ${chatJid}`);
            }
            // DON'T delete yet — only delete after the message is sent
        } catch (e) {
            console.error('[update] Failed to read restart.txt:', e.message);
        }
    }
    // ─────────────────────────────────────

    success('Configuration loaded.');
    await sleep(300);
    info('Installing plugins...');
    await sleep(300);
    const { map } = await loadPlugins();
    pluginMap = map;
    if (pluginMap.size === 0) { error('No plugins loaded. Exiting...'); process.exit(1); }
    success(`Loaded ${pluginMap.size} commands successfully.`);
    await sleep(500);
    log(chalk.gray(`  ─────────────────────────────────────────────\n`));
    info('Connecting to WhatsApp...\n');
    await connect();
}

async function connect() {
    const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 3000, 1023223821] }));
    sock = makeWASocket({
        version,
        auth: state,
        logger,
        browser: state.creds.registered ? Browsers.android('13') : Browsers.macOS('Chrome'),
        markOnlineOnConnect: false,
        generateHighQualityLinkPreview: false,
        defaultQueryTimeoutMs: 60000,
        getMessage: async (key) => getStored(key)
    });
    const originalSend = sock.sendMessage;
    sock.sendMessage = async function (...argsSend) {
        try {
            let [targetJid, content, options = {}] = argsSend;
            const isPrivateChat = targetJid && (targetJid.endsWith('@s.whatsapp.net') || targetJid.endsWith('@lid'));
            if (getAiTag() && isPrivateChat && content && typeof content === 'object') {
                const keys = Object.keys(content);
                const skipTypes = ['react', 'sticker', 'delete', 'protocolMessage', 'poll', 'ptv', 'audio'];
                const shouldSkip = keys.some(k => skipTypes.includes(k));
                if (!shouldSkip) content.ai = true;
            }
            const result = await originalSend.call(this, targetJid, content, options);
            if (result?.key?.id) {
                sentMessageIds.add(result.key.id);
                setTimeout(() => sentMessageIds.delete(result.key.id), 60000);
            }
            return result;
        } catch (err) { throw err; }
    };
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', handleConnectionUpdate);
    sock.ev.on('messages.upsert', handleMessagesUpsert);
    sock.ev.on('call', handleCalls);

    if (fs.existsSync(EVENTS_DIR)) {
        const files = fs.readdirSync(EVENTS_DIR).filter(f => f.endsWith('.js'));
        for (const file of files) {
            const mod = await import(`file://${path.join(EVENTS_DIR, file)}`);
            if (mod.default && typeof mod.default === 'function') mod.default(sock);
        }
    }
}

async function handleConnectionUpdate(update) {
    const { connection, lastDisconnect, qr } = update;
    if (qr) log(chalk.yellow(`\n  ⚠ Please scan the QR code above to connect.\n`));
    if (connection === 'open') {
        reconnectAttempts = 0;
        await sleep(1000);
        log(chalk.green(`
  ┌───────────────────────────────────────────┐
  │   👑  QUEEN XAVENA CONNECTED SUCCESSFULLY │
  │   User    : ${sock.user?.name || 'Unknown'}                  
  │   Number  : ${sock.user?.id.split(':')[0]}                  
  │   Prefix  : ${getPrefix() || '(none)'}                               
  │   Plugins : ${pluginMap.size}                               
  │   Mode    : ${getMode()}                            
  └───────────────────────────────────────────┘
        `));
        try {
            const botJid = sock.user.id.split(':')[0] + '@s.whatsapp.net';
            const deployMsg = 
`╭─「 *QUEEN XAVENA* 」─
│
│  🚀 *Deployment Successful!*
│  I am now online and ready to serve.
│
│  ━━━━━━━━━━━━━━━━━━
│  📦 *Plugins Loaded:* ${pluginMap.size}
│  ⚙️ *Mode:* ${getMode()}
│  🔣 *Prefix:* ${getPrefix() || '(none)'}
│  ━━━━━━━━━━━━━━━━━━
│
│  ⚠️ *IMPORTANT FIRST STEP*
│  Run this command first to load all plugins:
│
│  👉 *.update*
│
│  Do not use other commands until
│  the update is complete.
│
╰─ *Created by Lord Xaven* ─╯`;
            setTimeout(async () => { await sock.sendMessage(botJid, { text: deployMsg }); }, 3000);
        } catch (err) { console.error(chalk.red('[Deploy Message Error]:'), err.message); }

        // ─── RESTART NOTIFICATION (fixed) ───
        if (global.__pendingRestartNotification) {
            const targetJid = global.__pendingRestartNotification;
            delete global.__pendingRestartNotification;
            
            setTimeout(async () => {
                try {
                    await sock.sendMessage(targetJid, {
                        text: '✅ *Restart Successful!*\n\nThe bot has restarted with the latest code.\nAll systems are operational.'
                    });
                    console.log(`[update] Success message sent to ${targetJid}`);
                    
                    // Delete the restart flag only after success
                    const restartFlag = path.join(__dirname, 'restart.txt');
                    if (fs.existsSync(restartFlag)) fs.unlinkSync(restartFlag);
                } catch (e) {
                    console.error('[update] Failed to send success message:', e.message);
                }
            }, 5000);
        }
        // ────────────────────────────────

        return;
    }
    if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        if (statusCode === DisconnectReason.loggedOut || statusCode === 401) { error('Session invalid. Please regenerate a new session ID.'); process.exit(1); }
        if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) { error('Max reconnects reached. Exiting...'); process.exit(1); }
        reconnectAttempts++;
        const backoff = Math.min(BASE_BACKOFF_MS * reconnectAttempts, MAX_BACKOFF_MS);
        log(chalk.yellow(`\n  ⚠ Connection closed. Reconnecting in ${backoff / 1000}s...\n`));
        await delay(backoff);
        connect().catch(() => process.exit(1));
    }
}

async function handleMessagesUpsert({ messages, type }) {
    if (type !== 'notify') return;
    for (const m of messages) {
        try { await handleMessage(m); } catch (err) { error(`Handler error: ${err.message}`); }
    }
}

async function handleCalls(calls) {
    for (const call of calls) {
        try {
            if (call.status !== 'offer') continue;
            if (!getAnticall()) continue;
            await sock.rejectCall(call.id, call.from);
        } catch (e) {}
    }
}

async function handleMessage(m) {
    if (!m?.message || !m.key?.remoteJid) return;
    const jid = m.key.remoteJid;
    if (jid === 'status@broadcast' || jid.endsWith('@broadcast')) return;
    if (m.message?.reactionMessage) return;
    if (m.key.id) addToCache(m.key.id, m);

    // ─── OWNER TAG ───
    try {
        const tag = getOwnerTag();
        if (tag.enabled) {
            const userIsOwner = await isOwner(m, sock);
            const userIsSudo = await isSudo(m, sock);
            if (userIsOwner || userIsSudo) {
                await sock.sendMessage(jid, {
                    react: { text: tag.emoji, key: m.key }
                });
            }
        }
    } catch {}

    const currentPrefix = getPrefix();
    let rawText = m.message?.conversation || m.message?.extendedTextMessage?.text || m.message?.imageMessage?.caption || m.message?.videoMessage?.caption || '';
    if (m.message?.stickerMessage) {
        try {
            const buffer = await downloadMediaMessage(m, 'buffer', {}, { logger: console });
            if (buffer) {
                const hash = getStickerHash(buffer);
                const boundCmd = getBoundCommand(hash);
                if (boundCmd) { rawText = `${currentPrefix}${boundCmd}`; console.log(`[sticker-trigger] Activated command: ${boundCmd}`); }
            }
        } catch (err) { console.error('[sticker-trigger] Error:', err.message); }
    }
    if (jid.endsWith('@g.us') && m.key.participant) {
        if (isShadowbanned(jid, m.key.participant)) {
            try { await sock.sendMessage(jid, { delete: { remoteJid: jid, fromMe: false, id: m.key.id, participant: m.key.participant } }); } catch (err) {}
            return; 
        }
    }
    const firstWord = currentPrefix ? rawText.slice(currentPrefix.length).trim().split(/\s+/)[0].toLowerCase() : rawText.trim().split(/\s+/)[0].toLowerCase();
    const isCommand = currentPrefix ? (rawText.startsWith(currentPrefix) && pluginMap.has(firstWord)) : pluginMap.has(firstWord);

    if (!isCommand && rawText.trim()) {
        if (m.key.fromMe) {
            if (sentMessageIds.has(m.key.id)) { sentMessageIds.delete(m.key.id); return; }
        }
        const isOwn = await isOwner(m, sock);
        const isSud = await isSudo(m, sock);
        let role = 'Regular Member';
        if (isOwn) role = 'Lord Xaven (Your Creator / Supreme Owner)';
        else if (isSud) role = 'Sudo Admin';
        const chatType = jid.endsWith('@g.us') ? 'Group Chat' : 'Private DM';
        const pushName = m.pushName || 'User';
        const isNlpTrigger = /\bxavena\b/i.test(rawText); 
        const nlpMode = getNlpMode();
        if (nlpMode && isNlpTrigger) {
            const cleanText = rawText.replace(/\bxavena\b/gi, '').replace(/^[,.\s]+|[,.\s]+$/g, '').trim();
            if (cleanText) {
                if (getMode() === 'private' && !isOwn && !isSud) return;
                const availableCmds = Array.from(pluginMap.keys());
                const intent = await parseCommandIntent(cleanText, availableCmds);
                if (intent && intent.command && pluginMap.has(intent.command)) {
                    const plugin = pluginMap.get(intent.command);
                    const ctx = await buildContext(sock, m);
                    if (ctx) {
                        const intentArgs = Array.isArray(intent.args) ? intent.args.join(' ') : '';
                        ctx.text = `${currentPrefix || '.'}${intent.command} ${intentArgs}`.trim();
                        const [cmdRaw, ...args] = ctx.text.slice((currentPrefix || '.').length).trim().split(/\s+/);
                        const check = await canUse(m, plugin, sock);
                        if (check.ok) {
                            ctx.pluginMap = pluginMap;
                            await plugin.execute(sock, m, args, ctx);
                            const confirmPrompt = `You are Queen Xavena. The user told you: "${rawText}". You just successfully executed the "${intent.command}" command for them. Give a very short, natural confirmation in your persona.`;
                            const aiReply = await getChatbotResponse(confirmPrompt, pushName, role, chatType, jid);
                            if (aiReply) { await sock.sendMessage(jid, { text: aiReply }, { quoted: m }); }
                            return;
                        }
                    }
                }
            }
        }

        const chatbotMode = getChatbotMode();
        if (chatbotMode) {
            if (getMode() === 'private' && !isOwn && !isSud) return; 

            if (jid.endsWith('@g.us')) {
                const botNumber = extractRawId(sock.user.id);
                const botLid = sock.user.lid ? extractRawId(sock.user.lid) : null;
                const msgType = Object.keys(m.message)[0];
                const contextInfo = m.message[msgType]?.contextInfo;
                const mentions = contextInfo?.mentionedJid || [];
                const isMentioned = mentions.some(j => {
                    const raw = extractRawId(j);
                    return raw === botNumber || (botLid && raw === botLid);
                });
                let isReplyToBot = false;
                if (contextInfo && contextInfo.participant) {
                    const rawParticipant = extractRawId(contextInfo.participant);
                    isReplyToBot = rawParticipant === botNumber || (botLid && rawParticipant === botLid);
                }
                const isNameCalled = /\bxavena\b/i.test(rawText);

                if (!isMentioned && !isReplyToBot && !isNameCalled) {
                    saveChatMemory(jid, pushName, rawText);
                    return;
                }
            }

            const aiReply = await getChatbotResponse(rawText, pushName, role, chatType, jid);
            if (aiReply) { await sock.sendMessage(jid, { text: aiReply }, { quoted: m }); }
            return;
        }
        return; 
    }

    if (currentPrefix && !rawText.startsWith(currentPrefix)) return;
    const rawSender = m.key.participant || m.key.remoteJid;
    const resolvedSender = await getRealJid(rawSender, sock);
    const rawId = extractRawId(rawSender);
    if (isBanned([resolvedSender, rawId])) { await sock.sendMessage(jid, { text: `⛔ *Access Denied*` }, { quoted: m }); return; }
    if (m.key.fromMe && sentMessageIds.has(m.key.id)) { sentMessageIds.delete(m.key.id); return; }
    const ctx = await buildContext(sock, m);
    if (!ctx) return;
    if (m.message?.stickerMessage && rawText.startsWith(currentPrefix)) { ctx.text = rawText; }
    if (!ctx.text) return;
    let body = ctx.text;
    if (currentPrefix && body.startsWith(currentPrefix)) { body = body.slice(currentPrefix.length).trim(); }
    else if (!currentPrefix) { body = body.trim(); }
    else { return; }
    if (!body) return;
    const [cmdRaw, ...args] = body.split(/\s+/);
    const cmd = cmdRaw.toLowerCase();
    const plugin = pluginMap.get(cmd);
    if (!plugin) return;
    const currentMode = getMode();
    const userIsOwner = await isOwner(m, sock);
    const userIsSudo = await isSudo(m, sock);
    if (currentMode === 'private' && !userIsOwner && !userIsSudo) return;
    if (plugin.ownerOnly && !userIsOwner) { await ctx.reply('🔒 Owner only.'); return; }

    ctx.pluginMap = pluginMap;

    // ─── STEALTH MODE INTERCEPTOR ───
    if (getStealthMode()) {
        try { await sock.sendMessage(jid, { delete: m.key }); } catch (e) {}

        const originalReply = ctx.reply;
        ctx.reply = async (text) => {
            const res = await originalReply(text);
            if (res?.key?.id) {
                setTimeout(async () => {
                    try { await sock.sendMessage(jid, { delete: { remoteJid: jid, fromMe: true, id: res.key.id } }); } catch (e) {}
                }, 5000);
            }
            return res;
        };
    }
    // ────────────────────────────────

    try { await plugin.execute(sock, m, args, ctx); }
    catch (err) { console.error(chalk.red(`[Plugin Error] ${cmd}:`), err); try { await ctx.reply(`❌ *Command Error*`); } catch (e) {} }
}

process.on('unhandledRejection', (reason) => console.error(chalk.red('\n[ANTI-CRASH] Unhandled Rejection:'), reason));
process.on('uncaughtException', (err) => console.error(chalk.red('\n[ANTI-CRASH] Uncaught Exception:'), err));
async function shutdown(signal) {
    log(chalk.yellow(`\n  ⚠ Received ${signal}. Shutting down gracefully...`));
    if (sock) { try { await sock.end(undefined); } catch {} }
    process.exit(0);
}
process.on('SIGINT',  () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
start().catch((err) => { error(`Fatal Boot Error: ${err.message}`); process.exit(1); });