import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

const BEG_COOLDOWN = 4 * 60 * 60 * 1000; // 4 hours

export default {
    command: 'beg',
    description: 'Beg for spare change (4 hour cooldown)',
    category: 'Economy',
    ownerOnly: false,
    usage: 'beg',

    async execute(sock, m, args, ctx) {
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const now = Date.now();

        // Cooldown check
        const lastBeg = user.begLastUsed || 0;
        if (now - lastBeg < BEG_COOLDOWN) {
            const timeLeft = BEG_COOLDOWN - (now - lastBeg);
            const hours = Math.floor(timeLeft / 3600000);
            const mins = Math.floor((timeLeft % 3600000) / 60000);
            return ctx.reply(`🙏 *Slow down!*\n\nPeople are tired of you. Try again in *${hours}h ${mins}m*.`);
        }

        const amount = Math.floor(Math.random() * 40) + 10;

        // Add coins first (saves wallet)
        addCoins(senderId, amount);

        // Re-fetch and update cooldown field
        const updated = getUser(senderId);
        updated.begLastUsed = now;
        // Directly save via updateDB — but saveUser would overwrite; use a minimal save
        const { saveUser } = await import('../../lib/economy.js');
        saveUser(senderId, updated);

        const responses = [
            "A kind stranger gave you some coins.",
            "You found a coin on the floor.",
            "Someone took pity on you.",
            "You begged at the market and got a few coins.",
            "A rich man tossed you some change."
        ];
        const msg = responses[Math.floor(Math.random() * responses.length)];

        return ctx.reply(`🙏 *Begging Result*\n\n${msg}\n\n💰 *Earned:* ${amount.toLocaleString()} coins`);
    }
};