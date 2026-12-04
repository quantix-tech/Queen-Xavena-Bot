import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser, removeCoins, addCoins } from '../../lib/economy.js';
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
        const action = args[0]?.toLowerCase();

        if (!action) {
            let text = `📈 *STOCK MARKET*\n\n`;
            for (const [sym, s] of Object.entries(STOCKS)) {
                text += `${sym}: ${s.price.toLocaleString()} coins\n`;
                text += `  _${s.name}_\n\n`;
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
            if (user.wallet < cost) return ctx.reply(`❌ You need ${cost.toLocaleString()} coins.`);
            removeCoins(senderId, cost);
            user.portfolio[sym] = (user.portfolio[sym] || 0) + qty;
            saveUser(senderId, user);
            return ctx.reply(`📈 *Purchased!*\n\n${qty}x ${sym} @ ${stock.price.toLocaleString()} coins\nTotal: -${cost.toLocaleString()} coins`);
        }

        if (action === 'sell') {
            if (!user.portfolio[sym] || user.portfolio[sym] < qty) return ctx.reply(`❌ You don't own ${qty}x ${sym}.`);
            const revenue = stock.price * qty;
            user.portfolio[sym] -= qty;
            if (user.portfolio[sym] === 0) delete user.portfolio[sym];
            saveUser(senderId, user);
            addCoins(senderId, revenue);
            return ctx.reply(`📉 *Sold!*\n\n${qty}x ${sym} @ ${stock.price.toLocaleString()} coins\nTotal: +${revenue.toLocaleString()} coins`);
        }
    }
};