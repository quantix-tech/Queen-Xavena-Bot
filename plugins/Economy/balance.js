import { getPrefix } from '../../lib/config.js';
import { getUser, isSupremeId } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'balance',
    aliases: ['bal', 'money', 'coins'],
    description: 'Check your wallet and bank balance',
    category: 'Economy',
    ownerOnly: false,
    usage: 'balance',

    async execute(sock, m, args, ctx) {
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);

        const wallet = isSupremeId(senderId) ? '∞' : (user.wallet || 0).toLocaleString();
        const bank = isSupremeId(senderId) ? '∞' : (user.bank || 0).toLocaleString();
        const netWorth = isSupremeId(senderId) ? '∞' : ((user.wallet || 0) + (user.bank || 0)).toLocaleString();

        return ctx.reply(
            `💰 *Your Balance*\n\n` +
            `👛 *Wallet:* ${wallet} coins\n` +
            `🏦 *Bank:* ${bank} coins\n` +
            `💎 *Net Worth:* ${netWorth} coins`
        );
    }
};