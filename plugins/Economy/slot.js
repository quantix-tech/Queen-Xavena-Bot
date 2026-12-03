import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addCoins, saveUser } from '../../lib/economy.js';
import { extractRawId, isSupremeOwner } from '../../lib/utils.js';

const SYMBOLS = ['🍒', '🍋', '🍇', '💎', '7️⃣', '⭐'];
const SPIN_STEPS = 12;

// Generates a row of 3 random symbols
function spinReels() {
    return [
        SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)],
        SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)],
        SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]
    ];
}

// Formats the row as a string for the final result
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
        const user = getUser(senderId);
        const isSupreme = await isSupremeOwner(m, sock);

        const amount = parseInt(args[0]);

        if (isNaN(amount) || amount <= 0) {
            return ctx.reply(`🎰 *Slot Machine*\n\nUsage: \`${prefix}slots <amount>\`\nExample: \`${prefix}slots 500\``);
        }

        if (amount > 25000) {
            return ctx.reply('❌ Maximum bet is *25,000 coins*.');
        }

        if (!isSupreme && user.wallet < amount) {
            return ctx.reply(`❌ You don't have enough coins.\n*Your Wallet:* ${user.wallet.toLocaleString()} coins`);
        }

        // 1. Initial Spin Message
        const spinMsg = await sock.sendMessage(jid, {
            text: `🎰 *SPINNING...*\n\n[ ❓ | ❓ | ❓ ]`
        }, { quoted: m });

        // 2. Animate the spin (12 steps)
        for (let i = 0; i < SPIN_STEPS; i++) {
            const interimRow = spinReels();
            // Speed decreases as it gets closer to the end (dramatic effect)
            const delay = 80 + (i * 20);
            
            await new Promise(res => setTimeout(res, delay));
            
            try {
                await sock.sendMessage(jid, {
                    text: `🎰 *SPINNING...*\n\n${formatRow(interimRow)}`,
                    edit: spinMsg.key
                });
            } catch (e) {}
        }

        // 3. The Real Spin
        const finalRow = spinReels();
        const [a, b, c] = finalRow;
        
        let winAmount = 0;
        let payoutText = '';

        // Check Win Conditions
        if (a === b && b === c) {
            // Jackpot: 3 matching symbols
            if (a === '7️⃣') {
                winAmount = amount * 10;
                payoutText = '💥 *MEGA JACKPOT! Triple 7s!*';
            } else if (a === '💎') {
                winAmount = amount * 7;
                payoutText = '💎 *Diamond Jackpot!*';
            } else {
                winAmount = amount * 5;
                payoutText = '🎉 *Triple Match!*';
            }
        } else if (a === b || b === c || a === c) {
            // Small Win: 2 matching symbols
            winAmount = amount * 2;
            payoutText = '✅ *Double Match!*';
        } else {
            // No Match
            winAmount = -amount;
            payoutText = '❌ *No Match.*';
        }

        // 4. Apply the Transaction
        if (winAmount > 0) {
            if (!isSupreme) addCoins(senderId, winAmount);
            user.wins += 1;
        } else {
            if (!isSupreme) removeCoins(senderId, amount);
            user.losses += 1;
        }
        saveUser(senderId, user);

        // 5. Edit to Final Result
        let finalText = `🎰 *SLOT MACHINE*\n\n${formatRow(finalRow)}\n\n`;
        
        if (winAmount > 0) {
            finalText += `${payoutText}\n💰 *Profit:* +${winAmount.toLocaleString()} coins`;
        } else {
            finalText += `${payoutText}\n📉 *Loss:* -${amount.toLocaleString()} coins`;
        }

        await sock.sendMessage(jid, {
            text: finalText,
            edit: spinMsg.key
        });

        await ctx.react(winAmount > 0 ? '✅' : '❌');
    }
};