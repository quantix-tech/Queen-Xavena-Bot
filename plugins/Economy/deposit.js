import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addCoins } from '../../lib/economy.js';
import { extractRawId, isSupremeOwner } from '../../lib/utils.js';

export default {
    command: 'deposit',
    aliases: ['dep'],
    description: 'Move coins from your wallet to your bank',
    category: 'Economy',
    ownerOnly: false,
    usage: 'deposit <amount | all>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const isSupreme = await isSupremeOwner(m, sock);

        let amount = args[0]?.toLowerCase();
        if (!amount) return ctx.reply(`🏦 *Deposit*\n\nUsage: \`${prefix}deposit <amount | all>\``);

        if (amount === 'all') amount = user.wallet;
        else amount = parseInt(amount);

        if (isNaN(amount) || amount <= 0) return ctx.reply('❌ Please provide a valid amount.');

        if (!isSupreme && user.wallet < amount) {
            return ctx.reply(`❌ You don't have enough coins in your wallet.\n*Wallet:* ${user.wallet.toLocaleString()}`);
        }

        if (!isSupreme) {
            removeCoins(senderId, amount, false);
            addCoins(senderId, amount, true);
        }

        const updatedUser = getUser(senderId);

        return ctx.reply(`🏦 *Deposit Successful!*\n\n💵 *Deposited:* ${amount.toLocaleString()} coins\n💰 *Wallet:* ${isSupreme ? '∞' : updatedUser.wallet.toLocaleString()}\n🏦 *Bank:* ${isSupreme ? '∞' : updatedUser.bank.toLocaleString()}`);
    }
};