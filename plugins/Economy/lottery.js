import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, removeCoins } from '../../lib/economy.js';
import { extractRawId, getGroupMetadata } from '../../lib/utils.js';

const activeLotteries = new Map();
const TICKET_PRICE = 100;
const DURATION_MS = 5 * 60 * 1000;

export default {
    command: 'lottery',
    aliases: ['lotto'],
    description: 'Buy a lottery ticket in the group',
    category: 'Economy',
    ownerOnly: false,
    usage: 'lottery | lottery join',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderJid = m.key.participant || m.key.remoteJid;
        const senderId = extractRawId(senderJid);

        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Lottery only works in groups.');

        const action = args[0]?.toLowerCase();
        const lottery = activeLotteries.get(jid);

        if (action === 'join' || action === 'buy') {
            if (!lottery) return ctx.reply(`❌ No active lottery. Start one with \`${prefix}lottery\`.`);
            if (lottery.tickets.some(t => t.id === senderId)) return ctx.reply('❌ You already bought a ticket.');

            const user = getUser(senderId);
            if (user.wallet < TICKET_PRICE) return ctx.reply(`❌ You need ${TICKET_PRICE} coins.`);

            removeCoins(senderId, TICKET_PRICE);
            lottery.tickets.push({ id: senderId, jid: senderJid });

            return ctx.reply(`🎟️ *Ticket Purchased!*\n\nTotal tickets: ${lottery.tickets.length}\nPot: ${(lottery.tickets.length * TICKET_PRICE).toLocaleString()} coins`);
        }

        if (lottery) return ctx.reply(`🎟️ *Lottery in progress!*\n\nTickets: ${lottery.tickets.length}\nPot: ${(lottery.tickets.length * TICKET_PRICE).toLocaleString()} coins\n\nJoin with \`${prefix}lottery join\``);

        const user = getUser(senderId);
        if (user.wallet < TICKET_PRICE) return ctx.reply(`❌ You need ${TICKET_PRICE} coins to start.`);

        removeCoins(senderId, TICKET_PRICE);
        const newLottery = { tickets: [{ id: senderId, jid: senderJid }] };
        activeLotteries.set(jid, newLottery);

        setTimeout(async () => {
            const l = activeLotteries.get(jid);
            activeLotteries.delete(jid);
            if (!l || l.tickets.length === 0) return;

            const winner = l.tickets[Math.floor(Math.random() * l.tickets.length)];
            const pot = l.tickets.length * TICKET_PRICE;
            addCoins(winner.id, pot);

            let winnerName = winner.id;
            try {
                const meta = await getGroupMetadata(sock, jid);
                const p = meta.participants.find(p => extractRawId(p.id) === winner.id);
                if (p) winnerName = p.notify || p.name || winner.id;
            } catch (e) {}

            await sock.sendMessage(jid, { text: `🎉 *LOTTERY WINNER!*\n\n👑 ${winnerName}\n💰 Won: ${pot.toLocaleString()} coins\n\n_Purchased ${l.tickets.length} tickets._` });
        }, DURATION_MS);

        return ctx.reply(`🎟️ *LOTTERY STARTED!*\n\nTicket: ${TICKET_PRICE} coins\nPot grows with every ticket.\n\n_Winner drawn in 5 minutes._\nJoin with \`${prefix}lottery join\``);
    }
};