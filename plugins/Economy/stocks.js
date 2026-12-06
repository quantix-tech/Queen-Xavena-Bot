import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser, removeCoins, addCoins, isSupremeId } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';
import { STOCKS, getStock, updatePrices } from '../../lib/stocks.js';

export default {
    command: 'stocks',
    aliases: ['st', 'market'],
    description: 'Buy or sell stocks',
    category: 'Economy',
    ownerOnly: false,
    usage: 'stocks | stocks buy <SYM> <qty> | stocks sell <SYM> <qty>',

    async execute(sock, m, args, ctx) {
        updatePrices();
        const prefix = getPrefix();
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const isSupreme = isSupremeId(senderId);
        const action = args[0]?.toLowerCase();

        if (!action) {
            let text = `📈 *STOCK MARKET*\n\n`;
            for (const [sym, s] of Object.entries(STOCKS)) {
                text += `*${sym}*: ${s.price.toLocaleString()} coins\n  _${s.name}_\n\n`;
            }
            text += `Buy: \`${prefix}stocks buy QXB 5\`\nSell: \`${prefix}stocks sell QXB 5\``;
            return ctx.reply(text);
        }

        const sym = args[1]?.toUpperCase();
        const qty = parseInt(args[2]);
        const stock = getStock(sym);
        if (!stock) return ctx.reply('❌ Unknown stock.');
        if (isNaN(qty) || qty <= 0) return ctx.reply('❌ Invalid quantity.');

        const user = getUser(senderId);
        if (!user.portfolio) user.portfolio = {};

        if (action === 'buy') {
            const cost = stock.price * qty;
            if (!isSupreme && user.wallet < cost) return ctx.reply(`❌ Need ${cost.toLocaleString()} coins.`);

            if (!isSupreme) removeCoins(senderId, cost);
            const updated = getUser(senderId);
            if (!updated.portfolio) updated.portfolio = {};
            updated.portfolio[sym] = (updated.portfolio[sym] || 0) + qty;
            saveUser(senderId, updated);

            return ctx.reply(`📈 *PURCHASED!*\n\n📊 ${qty}x ${sym} @ ${stock.price.toLocaleString()}\n💰 Total: -${cost.toLocaleString()} coins`);
        }

        if (action === 'sell') {
            if (!user.portfolio[sym] || user.portfolio[sym] < qty) return ctx.reply(`❌ You don't own ${qty}x ${sym}.`);

            const revenue = stock.price * qty;
            const updated = getUser(senderId);
            updated.portfolio[sym] -= qty;
            if (updated.portfolio[sym] === 0) delete updated.portfolio[sym];
            saveUser(senderId, updated);

            addCoins(senderId, revenue);
            return ctx.reply(`📉 *SOLD!*\n\n📊 ${qty}x ${sym} @ ${stock.price.toLocaleString()}\n💰 Total: +${revenue.toLocaleString()} coins`);
        }
    }
};