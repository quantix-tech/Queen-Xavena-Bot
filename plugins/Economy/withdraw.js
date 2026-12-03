import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addCoins } from '../../lib/economy.js';
import { extractRawId, isSupremeOwner } from '../../lib/utils.js';

export default {
    command: 'withdraw',
    aliases: ['with'],
    description: 'Move coins from your bank to your wallet',
    category: 'Economy',
    ownerOnly: false,
    usage: 'withdraw <amount | all>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const isSupreme = await isSupremeOwner(m, sock);

        let amount = args[0]?.toLowerCase();
        if (!amount) return ctx.reply(`🏦 *Withdraw*\n\nUsage: \`${prefix}withdraw <amount | all>\``);

        if (amount === 'all') amount = user.bank;
        else amount = parseInt(amount);

        if (isNaN(amount) || amount <= 0) return ctx.reply('❌ Please provide a valid amount.');

        if (!isSupreme && user.bank < amount) {
            return ctx.reply(`❌ You don't have enough coins in your bank.\n*Bank:* ${user.bank.toLocaleString()}`);
        }

        if (!isSupreme) {
            removeCoins(senderId, amount, true);
            addCoins(senderId, amount, false);
        }

        const updatedUser = getUser(senderId);

        return ctx.reply(`🏦 *Withdrawal Successful!*\n\n💵 *Withdrew:* ${amount.toLocaleString()} coins\n💰 *Wallet:* ${isSupreme ? '∞' : updatedUser.wallet.toLocaleString()}\n🏦 *Bank:* ${isSupreme ? '∞' : updatedUser.bank.toLocaleString()}`);
    }
};