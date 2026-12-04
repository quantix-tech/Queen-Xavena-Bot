import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, removeCoins, addItem } from '../../lib/economy.js';
import { BLACKMARKET_ITEMS } from '../../lib/blackmarket.js';
import { extractRawId, isSupremeOwner } from '../../lib/utils.js';

export default {
    command: 'blackmarket',
    aliases: ['bm', 'bm'],
    description: 'Buy rare items from the black market',
    category: 'Economy',
    ownerOnly: false,
    usage: 'blackmarket | blackmarket buy <item>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const isSupreme = await isSupremeOwner(m, sock);

        const action = args[0]?.toLowerCase();

        // ─── BUY ───
        if (action === 'buy') {
            const itemId = args[1]?.toLowerCase();
            const item = BLACKMARKET_ITEMS[itemId];

            if (!item) {
                return ctx.reply(`❌ Unknown blackmarket item *${itemId}*.`);
            }

            if (!isSupreme && user.wallet < item.price) {
                return ctx.reply(`❌ You need *${item.price.toLocaleString()} coins* for ${item.name}.\n\n*Your Wallet:* ${user.wallet.toLocaleString()}`);
            }

            if (!isSupreme) removeCoins(senderId, item.price);
            addItem(senderId, itemId);

            return ctx.reply(
                `✅ *BLACK MARKET PURCHASE!*\n\n` +
                `🎁 *Item:* ${item.name}\n` +
                `⭐ *Rarity:* ${item.rarity}\n` +
                `💰 *Price:* ${isSupreme ? '∞' : item.price.toLocaleString()} coins\n\n` +
                `📝 ${item.description}`
            );
        }

        // ─── LIST ───
        let text = `🕶️ *BLACK MARKET*\n\n`;
        text += `_Rare items for those who can afford them._\n\n`;

        for (const item of Object.values(BLACKMARKET_ITEMS)) {
            const rarityEmoji = item.rarity === 'Legendary' ? '🌟' : item.rarity === 'Epic' ? '💜' : '💙';
            text += `${rarityEmoji} *${item.name}*\n`;
            text += `  ▸ Rarity: ${item.rarity}\n`;
            text += `  ▸ Price: ${item.price.toLocaleString()} coins\n`;
            text += `  ▸ ${item.description}\n`;
            text += `  ▸ \`${prefix}blackmarket buy ${item.id}\`\n\n`;
        }

        text += `_⚠️ These items cannot be sold back._`;

        return ctx.reply(text);
    }
};