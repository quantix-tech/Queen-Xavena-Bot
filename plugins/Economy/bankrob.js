import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser, addCoins, removeCoins } from '../../lib/economy.js';
import { extractRawId, isSupremeOwner, getGroupMetadata } from '../../lib/utils.js';

const activeHeists = new Map(); // jid -> { leader, bet, players: [], timeout }

export default {
    command: 'bankrob',
    aliases: ['heist'],
    description: 'Start or join a group bank heist',
    category: 'Economy',
    ownerOnly: false,
    usage: 'bankrob start <bet> | bankrob join',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        
        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Bank heists can only happen in groups.');

        const action = args[0]?.toLowerCase();
        const isSupreme = await isSupremeOwner(m, sock);
        
        // ─── START HEIST ───
        if (action === 'start') {
            if (activeHeists.has(jid)) return ctx.reply('❌ A heist is already being planned in this group!');
            
            const bet = parseInt(args[1]);
            if (isNaN(bet) || bet < 100) return ctx.reply('❌ Minimum bet is *100 coins*.');

            const user = getUser(senderId);
            if (!isSupreme && user.wallet < bet) return ctx.reply('❌ You don\'t have enough coins for this bet.');

            // Deduct bet
            if (!isSupreme) removeCoins(senderId, bet);

            activeHeists.set(jid, {
                leader: senderId,
                bet,
                players: [senderId],
                startTime: Date.now()
            });

            // Auto-resolve after 60 seconds
            const timeout = setTimeout(async () => {
                await resolveHeist(sock, jid);
            }, 60000);

            activeHeists.get(jid).timeout = timeout;

            return ctx.reply(
                `🏦 *BANK HEIST STARTED!*\n\n` +
                `👑 *Leader:* @${senderId}\n` +
                `💰 *Entry Fee:* ${bet.toLocaleString()} coins\n` +
                `👥 *Players:* 1\n\n` +
                `Type \`${prefix}bankrob join\` to join!\n` +
                `_Heist begins in 60 seconds..._`,
                { mentions: [`${senderId}@s.whatsapp.net`] }
            );
        }

        // ─── JOIN HEIST ───
        if (action === 'join') {
            const heist = activeHeists.get(jid);
            if (!heist) return ctx.reply(`❌ No active heist. Start one with \`${prefix}bankrob start <bet>\`.`);

            if (heist.players.includes(senderId)) return ctx.reply('❌ You are already in the heist!');

            const user = getUser(senderId);
            if (!isSupreme && user.wallet < heist.bet) return ctx.reply(`❌ You need *${heist.bet}* coins to join.`);

            if (!isSupreme) removeCoins(senderId, heist.bet);
            heist.players.push(senderId);

            return ctx.reply(
                `✅ @${senderId} joined the heist!\n\n` +
                `👥 *Players:* ${heist.players.length}\n` +
                `💰 *Total Pot:* ${(heist.players.length * heist.bet).toLocaleString()} coins\n\n` +
                `_Get ready..._`,
                { mentions: [`${senderId}@s.whatsapp.net`] }
            );
        }

        // ─── CANCEL ───
        if (action === 'cancel') {
            const heist = activeHeists.get(jid);
            if (!heist) return ctx.reply('❌ No active heist.');
            if (heist.leader !== senderId && !isSupreme) return ctx.reply('❌ Only the leader can cancel.');

            clearTimeout(heist.timeout);
            activeHeists.delete(jid);
            
            // Refund everyone
            for (const p of heist.players) {
                addCoins(p, heist.bet);
            }

            return ctx.reply('🛑 *Heist Cancelled.* Everyone got their money back.');
        }

        return ctx.reply(`🏦 *Bank Heist*\n\n1. \`${prefix}bankrob start <bet>\` — Start a heist\n2. \`${prefix}bankrob join\` — Join the heist\n3. \`${prefix}bankrob cancel\` — Cancel (leader only)`);
    }
};

// ─── RESOLVER ───
async function resolveHeist(sock, jid) {
    const heist = activeHeists.get(jid);
    if (!heist) return;
    
    activeHeists.delete(jid);

    const totalPot = heist.players.length * heist.bet;
    const successChance = Math.min(0.4 + (heist.players.length * 0.1), 0.8); // More players = better chance
    const isSuccess = Math.random() < successChance;

    if (isSuccess) {
        const payoutEach = Math.floor(totalPot / heist.players.length);
        for (const p of heist.players) {
            addCoins(p, payoutEach);
        }

        await sock.sendMessage(jid, {
            text: `💸 *HEIST SUCCESSFUL!*\n\nThe vault was cracked wide open!\n\n💰 *Total Loot:* ${totalPot.toLocaleString()} coins\n👥 *Split:* ${payoutEach.toLocaleString()} coins each to ${heist.players.length} players!`
        });
    } else {
        await sock.sendMessage(jid, {
            text: `🚔 *HEIST FAILED!*\n\nThe police arrived and everyone fled empty-handed.\n\n💸 *Lost:* ${heist.bet.toLocaleString()} coins each.`
        });
    }
}