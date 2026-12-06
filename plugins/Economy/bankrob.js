import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, removeCoins, isSupremeId } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

const activeHeists = new Map();

export default {
    command: 'bankrob',
    aliases: ['heist'],
    description: 'Start or join a group bank heist',
    category: 'Economy',
    ownerOnly: false,
    usage: 'bankrob start <bet> | bankrob join | bankrob cancel',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const senderName = m.pushName || senderId;
        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Groups only.');

        const action = args[0]?.toLowerCase();
        const isSupreme = isSupremeId(senderId);

        if (action === 'start') {
            if (activeHeists.has(jid)) return ctx.reply('❌ Heist already running.');
            const bet = parseInt(args[1]);
            if (isNaN(bet) || bet < 100) return ctx.reply('❌ Min bet: 100.');

            const user = getUser(senderId);
            if (!isSupreme && user.wallet < bet) return ctx.reply('❌ Not enough coins.');
            if (!isSupreme) removeCoins(senderId, bet);

            const heist = {
                leader: senderId, leaderName: senderName,
                bet, players: [{ id: senderId, name: senderName }],
                timeout: setTimeout(() => resolveHeist(sock, jid), 60000)
            };
            activeHeists.set(jid, heist);

            return ctx.reply(
                `🏦 *BANK HEIST STARTED!*\n\n` +
                `👑 *Leader:* ${senderName}\n` +
                `💰 *Entry:* ${bet.toLocaleString()} coins\n\n` +
                `Join with \`${prefix}bankrob join\`\n_60s countdown._`
            );
        }

        if (action === 'join') {
            const h = activeHeists.get(jid);
            if (!h) return ctx.reply('❌ No active heist.');
            if (h.players.some(p => p.id === senderId)) return ctx.reply('❌ Already joined.');

            const user = getUser(senderId);
            if (!isSupreme && user.wallet < h.bet) return ctx.reply(`❌ Need ${h.bet.toLocaleString()} coins.`);
            if (!isSupreme) removeCoins(senderId, h.bet);
            h.players.push({ id: senderId, name: senderName });

            return ctx.reply(`✅ ${senderName} joined!\n\nPlayers: ${h.players.length}\nPot: ${(h.players.length * h.bet).toLocaleString()}`);
        }

        if (action === 'cancel') {
            const h = activeHeists.get(jid);
            if (!h) return ctx.reply('❌ No active heist.');
            if (h.leader !== senderId && !isSupreme) return ctx.reply('❌ Only leader can cancel.');
            clearTimeout(h.timeout);
            activeHeists.delete(jid);
            for (const p of h.players) addCoins(p.id, h.bet);
            return ctx.reply('🛑 Cancelled. Refunded.');
        }

        return ctx.reply(`🏦 *Bank Heist*\n\n\`${prefix}bankrob start <bet>\`\n\`${prefix}bankrob join\`\n\`${prefix}bankrob cancel\``);
    }
};

async function resolveHeist(sock, jid) {
    const h = activeHeists.get(jid);
    if (!h) return;
    activeHeists.delete(jid);

    const heistMsg = await sock.sendMessage(jid, {
        text: `🏦 *HEIST IN PROGRESS...*\n\n🥷 Masking up...`
    });

    const stages = [
        '🥷 Masking up...',
        '🔓 Bypassing security...',
        '🚨 Disabling alarms...',
        '💰 Breaking into vault...',
        '🏃 Escaping with the loot...'
    ];

    for (let i = 0; i < stages.length; i++) {
        await new Promise(r => setTimeout(r, 700 + i * 100));
        try {
            await sock.sendMessage(jid, { text: `🏦 *HEIST IN PROGRESS...*\n\n${stages[i]}`, edit: heistMsg.key });
        } catch (e) {}
    }

    const pot = h.players.length * h.bet;
    const success = Math.random() < Math.min(0.4 + h.players.length * 0.1, 0.8);

    if (success) {
        const each = Math.floor(pot / h.players.length);
        for (const p of h.players) addCoins(p.id, each);
        await sock.sendMessage(jid, {
            text: `💸 *HEIST SUCCESSFUL!*\n\n💰 *Total Pot:* ${pot.toLocaleString()}\n👥 *Each got:* ${each.toLocaleString()} coins\n\n_Players: ${h.players.map(p => p.name).join(', ')}_`,
            edit: heistMsg.key
        });
    } else {
        await sock.sendMessage(jid, {
            text: `🚔 *HEIST FAILED!*\n\nThe police arrived. Everyone fled empty-handed.\n\n💸 *Lost:* ${h.bet.toLocaleString()} coins each.`,
            edit: heistMsg.key
        });
    }
}