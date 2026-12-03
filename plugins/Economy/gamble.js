import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addCoins, saveUser } from '../../lib/economy.js';
import { extractRawId, isSupremeOwner } from '../../lib/utils.js';

export default {
    command: 'gamble',
    aliases: ['bet', 'flip'],
    description: 'Gamble your coins for a 50/50 chance to double or lose',
    category: 'Economy',
    ownerOnly: false,
    usage: 'gamble <amount>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const isSupreme = await isSupremeOwner(m, sock);

        const amount = parseInt(args[0]);

        if (isNaN(amount) || amount <= 0) {
            return ctx.reply(`🎰 *Gamble*\n\nUsage: \`${prefix}gamble <amount>\`\nExample: \`${prefix}gamble 500\``);
        }

        if (amount > 50000) return ctx.reply('❌ Maximum bet is *50,000 coins*.');

        // 👇 FETCH USER FRESH
        let user = getUser(senderId);

        if (!isSupreme && user.wallet < amount) {
            return ctx.reply(`❌ You don't have enough coins.\n*Your Wallet:* ${user.wallet.toLocaleString()} coins`);
        }

        await ctx.react('🎲');
        const isWin = Math.random() < 0.5;
        
        if (isWin) {
            if (!isSupreme) addCoins(senderId, amount);
            
            // 👇 FETCH USER AGAIN FOR WINS
            user = getUser(senderId);
            user.wins += 1;
            saveUser(senderId, user);

            return ctx.reply(`🎉 *YOU WON!*\n\nYou gambled *${amount.toLocaleString()} coins* and doubled it!\n\n💰 *Profit:* +${amount.toLocaleString()} coins`);
        } else {
            if (!isSupreme) removeCoins(senderId, amount);
            
            // 👇 FETCH USER AGAIN FOR LOSSES
            user = getUser(senderId);
            user.losses += 1;
            saveUser(senderId, user);

            return ctx.reply(`💸 *YOU LOST!*\n\nYou gambled *${amount.toLocaleString()} coins* and lost it all.\n\n📉 *Loss:* -${amount.toLocaleString()} coins`);
        }
    }
};