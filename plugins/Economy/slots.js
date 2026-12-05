import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addCoins, saveUser, isSupremeId } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

const SYMBOLS = ['🍒', '🍋', '🍇', '💎', '7️⃣', '⭐'];
const SPIN_STEPS = 12;

function spinReels() {
    return [
        SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)],
        SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)],
        SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]
    ];
}

function formatRow(row) {
    return `[ ${row[0]} | ${row[1]} | ${row[2]} ]`;
}

export default {
    command: 'slots',
    aliases: ['slot', 'spin'],
    description: 'Play the slot machine',
    category: 'Economy',
    ownerOnly: false,
    usage: 'slots <amount>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const isSupreme = isSupremeId(senderId);

        const amount = parseInt(args[0]);

        if (isNaN(amount) || amount <= 0) {
            return ctx.reply(`🎰 *Slot Machine*\n\nUsage: \`${prefix}slots <amount>\`\nExample: \`${prefix}slots 500\``);
        }

        if (amount > 25000) return ctx.reply('❌ Maximum bet is *25,000 coins*.');

        let user = getUser(senderId);

        if (!isSupreme && user.wallet < amount) {
            return ctx.reply(`❌ Not enough coins.\n*Your Wallet:* ${user.wallet.toLocaleString()}`);
        }

        const spinMsg = await sock.sendMessage(jid, {
            text: `🎰 *SPINNING...*\n\n[ ❓ | ❓ | ❓ ]`
        }, { quoted: m });

        for (let i = 0; i < SPIN_STEPS; i++) {
            const interimRow = spinReels();
            const delay = 80 + (i * 20);
            await new Promise(res => setTimeout(res, delay));
            try {
                await sock.sendMessage(jid, {
                    text: `🎰 *SPINNING...*\n\n${formatRow(interimRow)}`,
                    edit: spinMsg.key
                });
            } catch (e) {}
        }

        const finalRow = spinReels();
        const [a, b, c] = finalRow;

        let winAmount = 0;
        let payoutText = '';

        if (a === b && b === c) {
            if (a === '7️⃣') { winAmount = amount * 10; payoutText = '💥 *MEGA JACKPOT! Triple 7s!*'; }
            else if (a === '💎') { winAmount = amount * 7; payoutText = '💎 *Diamond Jackpot!*'; }
            else { winAmount = amount * 5; payoutText = '🎉 *Triple Match!*'; }
        } else if (a === b || b === c || a === c) {
            winAmount = amount * 2;
            payoutText = '✅ *Double Match!*';
        } else {
            winAmount = -amount;
            payoutText = '❌ *No Match.*';
        }

        if (winAmount > 0) {
            if (!isSupreme) addCoins(senderId, winAmount);
            user = getUser(senderId);
            user.wins += 1;
            saveUser(senderId, user);
        } else {
            if (!isSupreme) removeCoins(senderId, amount);
            user = getUser(senderId);
            user.losses += 1;
            saveUser(senderId, user);
        }

        let finalText = `🎰 *SLOT MACHINE*\n\n${formatRow(finalRow)}\n\n`;
        if (winAmount > 0) {
            finalText += `${payoutText}\n💰 *Profit:* +${winAmount.toLocaleString()} coins`;
        } else {
            finalText += `${payoutText}\n📉 *Loss:* -${amount.toLocaleString()} coins`;
        }

        await sock.sendMessage(jid, { text: finalText, edit: spinMsg.key });
        await ctx.react(winAmount > 0 ? '✅' : '❌');
    }
};