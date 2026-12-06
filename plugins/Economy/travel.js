import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, removeCoins, saveUser, isSupremeId } from '../../lib/economy.js';
import { getItem, getUserAssets } from '../../lib/shopItems.js';
import { extractRawId } from '../../lib/utils.js';

const DESTINATIONS = [
    { name: 'Local Mall', baseCost: 50, reward: 100, emoji: '🛍️', staminaCost: 5 },
    { name: 'Beach Resort', baseCost: 150, reward: 300, emoji: '🏖️', staminaCost: 10 },
    { name: 'Mountain Lodge', baseCost: 300, reward: 600, emoji: '⛰️', staminaCost: 15 },
    { name: 'Luxury Cruise', baseCost: 1000, reward: 2000, emoji: '🚢', staminaCost: 20 },
    { name: 'Private Island', baseCost: 5000, reward: 10000, emoji: '🏝️', staminaCost: 30 }
];

const VEHICLE_BONUS = {
    bicycle: 0.10, keke: 0.15, bike: 0.20, corolla: 0.25,
    camry: 0.30, benz: 0.40, porsche: 0.50, lambo: 0.60, bugatti: 0.75
};

export default {
    command: 'travel',
    aliases: ['outing', 'goout'],
    description: 'Travel to earn money',
    category: 'Economy',
    ownerOnly: false,
    usage: 'travel',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const isSupreme = isSupremeId(senderId);

        const cars = getUserAssets(user.inventory, 'asset').filter(id => VEHICLE_BONUS[id]);
        let bestBonus = 0, bestCarName = null;
        for (const car of cars) {
            if (VEHICLE_BONUS[car] > bestBonus) {
                bestBonus = VEHICLE_BONUS[car];
                bestCarName = getItem(car).name;
            }
        }

        const dest = DESTINATIONS[Math.floor(Math.random() * DESTINATIONS.length)];

        if (user.stamina < dest.staminaCost && !isSupreme) {
            return ctx.reply(`⚡ *Too tired!*\n\nNeed ${dest.staminaCost} stamina. You have ${user.stamina}.\n\n_Use \`${prefix}rest\`._`);
        }

        let cost = dest.baseCost;
        let bonusText = '';
        if (bestCarName) {
            const disc = Math.floor(cost * bestBonus);
            cost -= disc;
            bonusText = `🚗 Comfort (${bestCarName}): -${disc.toLocaleString()}`;
        } else {
            const transport = Math.floor(cost * 0.20);
            cost += transport;
            bonusText = `🚌 No car, transport: +${transport.toLocaleString()}`;
        }

        if (user.wallet < cost && !isSupreme) {
            return ctx.reply(`❌ Can't afford.\n📍 ${dest.name} ${dest.emoji}\n💰 Cost: ${cost.toLocaleString()}\n👛 Wallet: ${user.wallet.toLocaleString()}`);
        }

        const travelMsg = await sock.sendMessage(jid, {
            text: `✈️ *TRAVEL...*\n\n🎫 Booking ticket...`
        }, { quoted: m });
        await ctx.react('✈️');

        const stages = [
            '🎫 Booking ticket...',
            '🛫 Boarding flight...',
            '🌍 Flying over clouds...',
            `📍 Arriving at ${dest.name} ${dest.emoji}...`
        ];
        for (const s of stages) {
            await new Promise(r => setTimeout(r, 800));
            try {
                await sock.sendMessage(jid, { text: `✈️ *TRAVEL...*\n\n${s}`, edit: travelMsg.key });
            } catch (e) {}
        }

        if (!isSupreme) removeCoins(senderId, cost);
        let earnings = dest.reward + Math.floor(Math.random() * 200);
        if (user.entertainment > 50) earnings = Math.floor(earnings * 1.2);
        if (!isSupreme) addCoins(senderId, earnings);

        const updated = getUser(senderId);
        updated.stamina = Math.max(0, updated.stamina - dest.staminaCost);
        saveUser(senderId, updated);

        await sock.sendMessage(jid, {
            text: `✈️ *TRAVEL COMPLETE!*\n\n📍 ${dest.name} ${dest.emoji}\n💸 Cost: ${cost.toLocaleString()}\n${bonusText}\n💵 Earned: +${earnings.toLocaleString()}\n⚡ Stamina: -${dest.staminaCost}\n\n📈 Profit: ${(earnings - cost).toLocaleString()}`,
            edit: travelMsg.key
        });
        await ctx.react('✅');
    }
};