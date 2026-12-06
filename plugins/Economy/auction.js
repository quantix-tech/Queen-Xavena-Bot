import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, removeCoins, addItem, removeItem } from '../../lib/economy.js';
import { getItem, SHOP_ITEMS } from '../../lib/shopItems.js';
import { extractRawId, getGroupMetadata } from '../../lib/utils.js';

const activeAuctions = new Map();

function resolveItemId(input) {
    if (!input) return null;
    const lower = input.toLowerCase().trim();
    if (SHOP_ITEMS[lower]) return lower;
    for (const [id, item] of Object.entries(SHOP_ITEMS)) {
        const nameClean = item.name.toLowerCase().replace(/[^\w]/g, '');
        const inputClean = lower.replace(/[^\w]/g, '');
        if (nameClean.includes(inputClean) || inputClean.includes(nameClean)) return id;
    }
    return null;
}

export default {
    command: 'auction',
    aliases: ['auc'],
    description: 'Auction an item to the highest bidder',
    category: 'Economy',
    ownerOnly: false,
    usage: 'auction <item> <startPrice> | auction bid <amount>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderJid = m.key.participant || m.key.remoteJid;
        const senderId = extractRawId(senderJid);

        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Auctions only work in groups.');

        const action = args[0]?.toLowerCase();

        if (action === 'bid') {
            const auction = activeAuctions.get(jid);
            if (!auction) return ctx.reply('❌ No active auction.');
            if (auction.seller === senderId) return ctx.reply('❌ You cannot bid on your own auction.');

            const amount = parseInt(args[1]);
            if (isNaN(amount) || amount <= auction.currentBid) {
                return ctx.reply(`❌ Bid must be higher than *${auction.currentBid.toLocaleString()} coins*.`);
            }

            const bidder = getUser(senderId);
            if (bidder.wallet < amount) return ctx.reply(`❌ Not enough coins.`);

            auction.currentBid = amount;
            auction.currentWinner = senderId;
            auction.winnerName = m.pushName || senderId;

            return ctx.reply(`🔥 *New Bid!*\n\n${auction.winnerName} bid *${amount.toLocaleString()} coins* for ${getItem(auction.itemId).name}!`);
        }

        let itemInput = null, startPrice = null;
        for (const arg of args) {
            const num = parseInt(arg);
            if (!isNaN(num) && num > 0) startPrice = num;
            else if (!itemInput) itemInput = arg;
        }

        if (!itemInput || !startPrice) {
            return ctx.reply(`🔨 *Auction*\n\n\`${prefix}auction <item> <startPrice>\`\n\`${prefix}auction bid <amount>\``);
        }

        if (activeAuctions.has(jid)) return ctx.reply('❌ Auction already running.');

        const itemId = resolveItemId(itemInput);
        if (!itemId) return ctx.reply(`❌ Unknown item *${itemInput}*.`);

        const item = getItem(itemId);
        const senderUser = getUser(senderId);

        if (!senderUser.inventory[itemId] || senderUser.inventory[itemId] < 1) {
            return ctx.reply(`❌ You don't have *${item.name}* to auction.`);
        }

        let senderName = m.pushName || senderId;
        try {
            const meta = await getGroupMetadata(sock, jid);
            const sP = meta.participants.find(p => extractRawId(p.id) === senderId);
            if (sP?.notify || sP?.name) senderName = sP.notify || sP.name;
        } catch (e) {}

        const auction = {
            itemId, startPrice, currentBid: startPrice - 1,
            currentWinner: null, winnerName: null,
            seller: senderId, sellerName,
            timeout: setTimeout(async () => {
                await resolveAuction(sock, jid);
            }, 90000)
        };
        activeAuctions.set(jid, auction);

        return ctx.reply(
            `🔨 *AUCTION STARTED!*\n\n` +
            `🎁 *Item:* ${item.name}\n` +
            `📤 *Seller:* ${senderName}\n` +
            `💰 *Start:* ${startPrice.toLocaleString()} coins\n\n` +
            `Bid with \`${prefix}auction bid <amount>\`\n90 seconds.`
        );
    }
};

async function resolveAuction(sock, jid) {
    const auction = activeAuctions.get(jid);
    if (!auction) return;
    activeAuctions.delete(jid);

    if (!auction.currentWinner) {
        await sock.sendMessage(jid, { text: `🔨 *Auction Ended* — No bids placed.\n${getItem(auction.itemId).name} remains with ${auction.sellerName}.` });
        return;
    }

    removeItem(auction.seller, auction.itemId);
    addItem(auction.currentWinner, auction.itemId);
    removeCoins(auction.currentWinner, auction.currentBid);
    addCoins(auction.seller, auction.currentBid);

    await sock.sendMessage(jid, {
        text:
            `🎉 *AUCTION COMPLETE!*\n\n` +
            `🎁 *Item:* ${getItem(auction.itemId).name}\n` +
            `👑 *Winner:* ${auction.winnerName}\n` +
            `💰 *Final Bid:* ${auction.currentBid.toLocaleString()} coins`
    });
}