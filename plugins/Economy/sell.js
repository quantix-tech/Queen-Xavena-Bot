import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, removeItem } from '../../lib/economy.js';
import { getItem } from '../../lib/shopItems.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'sell',
    aliases: ['liquidate'],
    description: 'Sell an inventory item for 50% of its shop price',
    category: 'Economy',
    ownerOnly: false,
    usage: 'sell <item> [qty]',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const inv = user.inventory || {};

        const itemId = args[0]?.toLowerCase();
        const qty = parseInt(args[1]) || 1;

        if (!itemId) return ctx.reply(`💸 *Sell*\n\nUsage: \`${prefix}sell <item> [qty]\`\nCheck \`${prefix}inventory\`.`);

        const item = getItem(itemId);
        if (!item) return ctx.reply(`❌ Unknown item *${itemId}*.`);

        if (!inv[itemId] || inv[itemId] < qty) {
            return ctx.reply(`❌ You don't have enough *${item.name}*.\n\n*Owned:* ${inv[itemId] || 0}\n*Trying to sell:* ${qty}`);
        }

        const sellPrice = Math.floor(item.price * 0.5);
        const totalReturn = sellPrice * qty;

        const sellMsg = await sock.sendMessage(jid, {
            text: `💸 *SELLING...*\n\n📢 Putting *${item.name}* on the market...`
        }, { quoted: m });

        await ctx.react('💸');

        const stages = [
            `📢 Putting *${item.name}* on the market...`,
            `🔍 Looking for a buyer...`,
            `🤝 Found a buyer!`,
            `💬 Negotiating the price...`,
            `💰 Buyer agreed to pay ${totalReturn.toLocaleString()} coins!`,
            `✅ Completing the sale...`
        ];

        for (let i = 0; i < stages.length; i++) {
            await new Promise(r => setTimeout(r, 700 + i * 100));
            try {
                await sock.sendMessage(jid, { text: `💸 *SELLING...*\n\n${stages[i]}`, edit: sellMsg.key });
            } catch (e) {}
        }

        for (let i = 0; i < qty; i++) removeItem(senderId, itemId);
        addCoins(senderId, totalReturn);

        await sock.sendMessage(jid, {
            text: `💸 *SALE COMPLETE!*\n\n🎁 *Item Sold:* ${item.name} (x${qty})\n💰 *Unit Price:* ${sellPrice.toLocaleString()} coins\n💰 *Total Earned:* +${totalReturn.toLocaleString()} coins`,
            edit: sellMsg.key
        });

        await ctx.react('✅');
    }
};