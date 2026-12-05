import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addItem, isSupremeId } from '../../lib/economy.js';
import { getItem } from '../../lib/shopItems.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'buy',
    description: 'Buy an item from the shop',
    category: 'Economy',
    ownerOnly: false,
    usage: 'buy <item> [qty]',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const isSupreme = isSupremeId(senderId);

        const itemId = args[0]?.toLowerCase();
        const qty = parseInt(args[1]) || 1;

        if (!itemId) return ctx.reply(`🛒 *Buy*\n\nUsage: \`${prefix}buy <item> [qty]\`\nCheck \`${prefix}shop\` for items.`);

        const item = getItem(itemId);
        if (!item) return ctx.reply(`❌ Unknown item *${itemId}*. Check \`${prefix}shop\`.`);

        if (qty < 1 || qty > 10) return ctx.reply('❌ Quantity must be between 1 and 10.');

        const totalCost = item.price * qty;
        const user = getUser(senderId);

        if (!isSupreme && user.wallet < totalCost) {
            return ctx.reply(`❌ Not enough coins!\n\n*${qty}x ${item.name}*\n💰 Total: ${totalCost.toLocaleString()}\n👛 Wallet: ${user.wallet.toLocaleString()}`);
        }

        // Animation
        const buyMsg = await sock.sendMessage(jid, {
            text: `🛒 *PURCHASING...*\n\n🔍 Finding ${item.name}...`
        }, { quoted: m });

        await ctx.react('🛒');

        const stages = [
            `🔍 Finding ${item.name}...`,
            `💰 Confirming payment...`,
            `💳 Processing transaction...`,
            `📦 Packing your order...`,
            `✅ Purchase complete!`
        ];

        for (let i = 0; i < stages.length; i++) {
            await new Promise(r => setTimeout(r, 600 + i * 100));
            try {
                await sock.sendMessage(jid, { text: `🛒 *PURCHASING...*\n\n${stages[i]}`, edit: buyMsg.key });
            } catch (e) {}
        }

        // Transaction
        if (!isSupreme) removeCoins(senderId, totalCost);
        for (let i = 0; i < qty; i++) addItem(senderId, itemId);

        await sock.sendMessage(jid, {
            text: `✅ *PURCHASE COMPLETE!*\n\n🎁 *Item:* ${item.name} (x${qty})\n💰 *Paid:* ${isSupreme ? 'FREE (Owner)' : totalCost.toLocaleString() + ' coins'}\n\n_Added to your inventory._`,
            edit: buyMsg.key
        });

        await ctx.react('✅');
    }
};