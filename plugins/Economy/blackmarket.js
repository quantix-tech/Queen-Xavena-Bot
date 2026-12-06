import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addItem, isSupremeId } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';
import { BLACKMARKET_ITEMS, getBlackmarketItem } from '../../lib/blackmarket.js';

export default {
    command: 'blackmarket',
    aliases: ['bm'],
    description: 'Buy rare items from the black market',
    category: 'Economy',
    ownerOnly: false,
    usage: 'blackmarket | blackmarket buy <item>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const isSupreme = isSupremeId(senderId);
        const user = getUser(senderId);
        const action = args[0]?.toLowerCase();

        if (action === 'buy') {
            const itemId = args[1]?.toLowerCase();
            const item = getBlackmarketItem(itemId);
            if (!item) return ctx.reply(`❌ Unknown item *${itemId}*.`);

            if (!isSupreme && user.wallet < item.price) {
                return ctx.reply(`❌ Need ${item.price.toLocaleString()} coins.\nYour wallet: ${user.wallet.toLocaleString()}`);
            }

            const buyMsg = await sock.sendMessage(jid, {
                text: `🕶️ *BLACK MARKET...*\n\n🤝 Meeting the dealer...`
            }, { quoted: m });
            await ctx.react('🕶️');

            const stages = [
                '🤝 Meeting the dealer...',
                '💼 Inspecting the goods...',
                '💰 Negotiating the price...',
                '📦 Making the exchange...',
                '✅ Deal complete!'
            ];

            for (let i = 0; i < stages.length; i++) {
                await new Promise(r => setTimeout(r, 700 + i * 100));
                try {
                    await sock.sendMessage(jid, { text: `🕶️ *BLACK MARKET...*\n\n${stages[i]}`, edit: buyMsg.key });
                } catch (e) {}
            }

            if (!isSupreme) removeCoins(senderId, item.price);
            addItem(senderId, itemId);

            await sock.sendMessage(jid, {
                text: `✅ *PURCHASE SUCCESSFUL!*\n\n🎁 *Item:* ${item.name}\n⭐ *Rarity:* ${item.rarity}\n💰 *Paid:* ${isSupreme ? '∞' : item.price.toLocaleString() + ' coins'}\n\n📝 ${item.description}`,
                edit: buyMsg.key
            });
            return ctx.react('✅');
        }

        let text = `🕶️ *BLACK MARKET*\n\n_Rare items for those who can afford them._\n\n`;
        for (const item of Object.values(BLACKMARKET_ITEMS)) {
            const emoji = item.rarity === 'Legendary' ? '🌟' : item.rarity === 'Epic' ? '💜' : '💙';
            text += `${emoji} *${item.name}*\n  Rarity: ${item.rarity}\n  Price: ${item.price.toLocaleString()} coins\n  ${item.description}\n  \`${prefix}blackmarket buy ${item.id}\`\n\n`;
        }
        text += `_⚠️ Items cannot be sold back._`;

        return ctx.reply(text);
    }
};