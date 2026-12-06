import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addCoins } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'withdraw',
    aliases: ['with'],
    description: 'Move coins from bank to wallet',
    category: 'Economy',
    ownerOnly: false,
    usage: 'withdraw <amount | all>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);

        let amount = args[0]?.toLowerCase() === 'all' ? user.bank : parseInt(args[0]);
        if (isNaN(amount) || amount <= 0) {
            return ctx.reply(`🏦 *Withdraw*\n\nUsage: \`${prefix}withdraw <amount | all>\``);
        }

        if (user.bank < amount) {
            return ctx.reply(`❌ You only have *${user.bank.toLocaleString()}* coins in your bank.`);
        }

        const withdrawMsg = await sock.sendMessage(jid, {
            text: `🏦 *WITHDRAWING...*\n\n🚶 Walking to the bank...`
        }, { quoted: m });

        await ctx.react('🏦');

        const stages = [
            '🚶 Walking to the bank...',
            '🪪 Verifying identity...',
            `📝 Filling withdrawal slip...`,
            '🔒 Opening vault...',
            '💵 Counting bills...',
            '✅ Cash in hand!'
        ];

        for (let i = 0; i < stages.length; i++) {
            await new Promise(r => setTimeout(r, 700 + i * 100));
            try {
                await sock.sendMessage(jid, { text: `🏦 *WITHDRAWING...*\n\n${stages[i]}`, edit: withdrawMsg.key });
            } catch (e) {}
        }

        removeCoins(senderId, amount, true);
        addCoins(senderId, amount, false);

        const u = getUser(senderId);
        await sock.sendMessage(jid, {
            text: `🏦 *WITHDRAWAL COMPLETE!*\n\n💵 *Withdrew:* ${amount.toLocaleString()} coins\n👛 *Wallet:* ${u.wallet.toLocaleString()}\n🏦 *Bank:* ${u.bank.toLocaleString()}\n\n_⚠️ This money is now vulnerable to robbers._`,
            edit: withdrawMsg.key
        });

        await ctx.react('✅');
    }
};