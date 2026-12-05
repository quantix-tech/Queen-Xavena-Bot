import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, saveUser } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

const WORK_COOLDOWN = 24 * 60 * 60 * 1000; // 24 hours

export default {
    command: 'work',
    aliases: ['job'],
    description: 'Work a full-day shift (24h cooldown, big pay)',
    category: 'Economy',
    ownerOnly: false,
    usage: 'work',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const now = Date.now();

        if (now - user.workLastUsed < WORK_COOLDOWN) {
            const timeLeft = WORK_COOLDOWN - (now - user.workLastUsed);
            const hours = Math.floor(timeLeft / 3600000);
            const mins = Math.floor((timeLeft % 3600000) / 60000);
            return ctx.reply(`😮‍💨 *You're exhausted!*\n\nYou already worked today. Rest for *${hours}h ${mins}m* before your next shift.`);
        }

        // 1. Start the animation
        const workMsg = await sock.sendMessage(jid, {
            text: `💼 *WORKING...*\n\n🚪 Clocking in...`
        }, { quoted: m });

        await ctx.react('💼');

        const stages = [
            '🚪 Clocking in...',
            '📋 Checking today\'s tasks...',
            '💻 Working hard...',
            '☕ Taking a coffee break...',
            '💼 Wrapping up...',
            '💰 Collecting your paycheck...'
        ];

        for (let i = 0; i < stages.length; i++) {
            await new Promise(r => setTimeout(r, 800 + i * 100));
            try {
                await sock.sendMessage(jid, {
                    text: `💼 *WORKING...*\n\n${stages[i]}`,
                    edit: workMsg.key
                });
            } catch (e) {}
        }

        // 2. Calculate payout
        const baseEarn = Math.floor(Math.random() * 400) + 300; // 300-700
        let totalEarn = baseEarn;
        let bonusText = '';

        // Laptop bonus
        if (user.inventory['laptop'] && user.inventory['laptop'] > 0) {
            const laptopBonus = Math.floor(baseEarn * 0.30 * user.inventory['laptop']);
            totalEarn += laptopBonus;
            bonusText += `\n💻 *Laptop Bonus:* +${laptopBonus.toLocaleString()}`;
        }

        // Entertainment bonus (feeling good = work better)
        if (user.entertainment > 70) {
            const entBonus = Math.floor(baseEarn * 0.15);
            totalEarn += entBonus;
            bonusText += `\n🎮 *Good Mood Bonus:* +${entBonus.toLocaleString()}`;
        }

        // Stamina penalty
        if (user.stamina < 30) {
            const penalty = Math.floor(totalEarn * 0.25);
            totalEarn -= penalty;
            bonusText += `\n⚡ *Low Stamina Penalty:* -${penalty.toLocaleString()}`;
        }

        // 3. Add coins
        addCoins(senderId, totalEarn);

        // 4. Re-fetch and update cooldown + stamina
        const updated = getUser(senderId);
        updated.workLastUsed = now;
        updated.stamina = Math.max(0, updated.stamina - 20);
        saveUser(senderId, updated);

        // 5. Final edit
        await sock.sendMessage(jid, {
            text: `💼 *WORK COMPLETE!*\n\n💰 *Base Pay:* ${baseEarn.toLocaleString()} coins${bonusText}\n\n💵 *Total Earned:* *${totalEarn.toLocaleString()} coins*\n⚡ *Stamina Used:* 20\n\n_Come back tomorrow for your next shift._`,
            edit: workMsg.key
        });

        await ctx.react('✅');
    }
};