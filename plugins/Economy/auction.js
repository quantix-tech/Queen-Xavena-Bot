import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, removeCoins, addItem, removeItem } from '../../lib/economy.js';
import { getItem } from '../../lib/shopItems.js';
import { extractRawId, getRealJid, getGroupMetadata } from '../../lib/utils.js';

const activeAuctions = new Map();

export default {
    command: 'auction',
    aliases: ['auc'],
    description: 'Auction an item to the highest bidder in the group',
    category: 'Economy',
    ownerOnly: false,
    usage: 'auction <item> <startPrice> | auction bid <amount>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderJid = m.key.participant || m.key.remoteJid;
        const senderId = await getRealJid(senderJid, sock);

        if (!jid.endsWith('@g.us')) return ctx.reply('❌ Auctions only work in groups.');

        const action = args[0]?.toLowerCase();

        // ─── BID ───
        if (action === 'bid') {
            const auction = activeAuctions.get(jid);
            if (!auction) return ctx.reply('❌ No active auction.');
            if (auction.seller === senderId) return ctx.reply('❌ You cannot bid on your own auction.');

            const amount = parseInt(args[1]);
            if (isNaN(amount) || amount <= auction.currentBid) {
                return ctx.reply(`❌ Bid must be higher than *${auction.currentBid.toLocaleString()} coins*.`);
            }

            const bidder = getUser(senderId);
            if (bidder.wallet < amount) {
                return ctx.reply(`❌ You don't have ${amount.toLocaleString()} coins.`);
            }

            auction.currentBid = amount;
            auction.currentWinner = senderId;
            auction.winnerJid = senderJid;

            return ctx.reply(
                `🔥 *New Bid!*\n\n@${senderId} bid *${amount.toLocaleString()} coins* for ${getItem(auction.itemId).name}!\n\n_Use \`${prefix}auction bid <amount>\` to outbid._`,
                { mentions: [senderJid] }
            );
        }

        // ─── CREATE AUCTION ───
        const itemId = args[0]?.toLowerCase();
        const startPrice = parseInt(args[1]);

        if (!itemId || isNaN(startPrice) || startPrice <= 0) {
            return ctx.reply(`🔨 *Auction*\n\nUsage:\n\`${prefix}auction <item> <startPrice>\` — Start an auction\n\`${prefix}auction bid <amount>\` — Bid\n\n_Example:_ \`${prefix}auction lambo 100000\``);
        }

        if (activeAuctions.has(jid)) {
            return ctx.reply('❌ An auction is already running in this group.');
        }

        const item = getItem(itemId);
        if (!item) return ctx.reply(`❌ Unknown item *${itemId}*.`);

        const senderUser = getUser(senderId);
        if (!senderUser.inventory[itemId] || senderUser.inventory[itemId] < 1) {
            return ctx.reply(`❌ You don't have *${item.name}* to auction.`);
        }

        // Get sender name for display
        let senderName = senderId;
        try {
            const metadata = await getGroupMetadata(sock, jid);
            const p = metadata.participants.find(p => extractRawId(p.id) === senderId);
            if (p) senderName = p.notify || p.name || senderId;
        } catch (e) {}

        const auction = {
            itemId,
            startPrice,
            currentBid: startPrice - 1, // First bid must be >= startPrice
            currentWinner: null,
            winnerJid: null,
            seller: senderId,
            sellerJid: senderJid,
            timeout: setTimeout(async () => {
                await resolveAuction(sock, jid);
            }, 90000) // 90 seconds
        };
        activeAuctions.set(jid, auction);

        return ctx.reply(
            `🔨 *AUCTION STARTED!*\n\n` +
            `🎁 *Item:* ${item.name}\n` +
            `📤 *Seller:* @${senderName}\n` +
            `💰 *Starting Price:* ${startPrice.toLocaleString()} coins\n\n` +
            `_Bid with \`${prefix}auction bid <amount>\`\nAuction ends in 90 seconds._`,
            { mentions: [senderJid] }
        );
    }
};

async function resolveAuction(sock, jid) {
    const auction = activeAuctions.get(jid);
    if (!auction) return;
    activeAuctions.delete(jid);

    if (!auction.currentWinner) {
        await sock.sendMessage(jid, {
            text: `🔨 *Auction Ended* — No bids were placed.\n\n${getItem(auction.itemId).name} remains with the seller.`
        });
        return;
    }

    // Execute trade
    removeItem(auction.seller, auction.itemId);
    addItem(auction.currentWinner, auction.itemId);
    removeCoins(auction.currentWinner, auction.currentBid);
    addCoins(auction.seller, auction.currentBid);

    await sock.sendMessage(jid, {
        text:
            `🎉 *AUCTION COMPLETE!*\n\n` +
            `🎁 *Item:* ${getItem(auction.itemId).name}\n` +
            `👑 *Winner:* @${auction.currentWinner}\n` +
            `💰 *Final Bid:* ${auction.currentBid.toLocaleString()} coins\n\n` +
            `_Thanks for participating!_`,
        mentions: [auction.winnerJid]
    });
}