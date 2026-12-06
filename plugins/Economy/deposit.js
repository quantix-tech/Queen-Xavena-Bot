import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addCoins } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'deposit',
    aliases: ['dep'],
    description: 'Move coins from wallet to bank',
    category: 'Economy',
    ownerOnly: false,
    usage: 'deposit <amount | all>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);

        let amount = args[0]?.toLowerCase() === 'all' ? user.wallet : parseInt(args[0]);
        if (isNaN(amount) || amount <= 0) {
            return ctx.reply(`🏦 *Deposit*\n\nUsage: \`${prefix}deposit <amount | all>\``);
        }

        if (user.wallet < amount) {
            return ctx.reply(`❌ You only have *${user.wallet.toLocaleString()}* coins in your wallet.`);
        }

        const depositMsg = await sock.sendMessage(jid, {
            text: `🏦 *DEPOSITING...*\n\n🚶 Walking to the bank...`
        }, { quoted: m });

        await ctx.react('🏦');

        const stages = [
            '🚶 Walking to the bank...',
            `📝 Filling deposit slip for ${amount.toLocaleString()} coins...`,
            '🔒 Vault opening...',
            '💰 Counting coins...',
            '✅ Deposit confirmed!'
        ];

        for (let i = 0; i < stages.length; i++) {
            await new Promise(r => setTimeout(r, 700 + i * 100));
            try {
                await sock.sendMessage(jid, { text: `🏦 *DEPOSITING...*\n\n${stages[i]}`, edit: depositMsg.key });
            } catch (e) {}
        }

        removeCoins(senderId, amount, false);
        addCoins(senderId, amount, true);

        const u = getUser(senderId);
        await sock.sendMessage(jid, {
            text: `🏦 *DEPOSIT COMPLETE!*\n\n💵 *Deposited:* ${amount.toLocaleString()} coins\n👛 *Wallet:* ${u.wallet.toLocaleString()}\n🏦 *Bank:* ${u.bank.toLocaleString()}\n\n_Your money is now safe from robbers._`,
            edit: depositMsg.key
        });

        await ctx.react('✅');
    }
};