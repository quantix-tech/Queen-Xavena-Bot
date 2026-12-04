import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, removeCoins, saveUser } from '../../lib/economy.js';
import { getItem, getUserAssets } from '../../lib/shopItems.js';
import { extractRawId, isSupremeOwner } from '../../lib/utils.js';

const TRAVEL_DESTINATIONS = [
    { name: 'Local Mall', baseCost: 50, reward: 100, emoji: '🛍️', staminaCost: 5 },
    { name: 'Beach Resort', baseCost: 150, reward: 300, emoji: '🏖️', staminaCost: 10 },
    { name: 'Mountain Lodge', baseCost: 300, reward: 600, emoji: '⛰️', staminaCost: 15 },
    { name: 'Luxury Cruise', baseCost: 1000, reward: 2000, emoji: '🚢', staminaCost: 20 },
    { name: 'Private Island Trip', baseCost: 5000, reward: 10000, emoji: '🏝️', staminaCost: 30 }
];

const VEHICLE_BONUS = {
    bicycle: 0.10, keke: 0.15, bike: 0.20, corolla: 0.25,
    camry: 0.30, benz: 0.40, porsche: 0.50, lambo: 0.60, bugatti: 0.75
};

export default {
    command: 'travel',
    aliases: ['outing', 'goout'],
    description: 'Travel to earn money (needs car & stamina)',
    category: 'Economy',
    ownerOnly: false,
    usage: 'travel',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        let user = getUser(senderId);
        const isSupreme = await isSupremeOwner(m, sock);

        // 1. Find best car
        const cars = getUserAssets(user.inventory, 'asset').filter(id => VEHICLE_BONUS[id]);
        let bestBonus = 0;
        let bestCarName = null;
        for (const car of cars) {
            if (VEHICLE_BONUS[car] > bestBonus) {
                bestBonus = VEHICLE_BONUS[car];
                bestCarName = getItem(car).name;
            }
        }

        // 2. Pick destination
        const destination = TRAVEL_DESTINATIONS[Math.floor(Math.random() * TRAVEL_DESTINATIONS.length)];

        // 3. Stamina check
        if (user.stamina < destination.staminaCost && !isSupreme) {
            return ctx.reply(`⚡ *Too tired!*\n\nYou need ${destination.staminaCost} stamina for this trip, you have ${user.stamina}.\n\n_Use \`${getPrefix()}rest\` to recover._`);
        }

        // 4. Cost calculation
        let cost = destination.baseCost;
        let bonusText = '';
        if (bestCarName) {
            const discount = Math.floor(cost * bestBonus);
            cost -= discount;
            bonusText = `🚗 *Comfort (${bestCarName}):* -${discount.toLocaleString()} coins`;
        } else {
            const transport = Math.floor(cost * 0.20);
            cost += transport;
            bonusText = `🚌 *No car, paid transport:* +${transport.toLocaleString()} coins`;
        }

        if (user.wallet < cost && !isSupreme) {
            return ctx.reply(`❌ *You can't afford this trip.*\n\n📍 *Destination:* ${destination.name} ${destination.emoji}\n💰 *Cost:* ${cost.toLocaleString()} coins${bonusText}\n👛 *Wallet:* ${user.wallet.toLocaleString()}`);
        }

        // 5. Start the animated message
        const travelMsg = await sock.sendMessage(jid, {
            text: `✈️ *TRAVEL...*\n\n🎫 Booking ticket...\n📍 Destination: _???_`
        }, { quoted: m });

        await ctx.react('✈️');

        const stages = [
            `🎫 Booking ticket...`,
            `🛫 Boarding flight...`,
            `🌍 Flying over the clouds...`,
            `📍 Arriving at ${destination.name} ${destination.emoji}...`
        ];

        for (let i = 0; i < stages.length; i++) {
            await new Promise(r => setTimeout(r, 800));
            try {
                await sock.sendMessage(jid, {
                    text: `✈️ *TRAVEL...*\n\n${stages[i]}\n📍 Destination: ${i === stages.length - 1 ? `${destination.name} ${destination.emoji}` : '_???'}`,
                    edit: travelMsg.key
                });
            } catch (e) {}
        }

        // 6. Complete transaction
        if (!isSupreme) removeCoins(senderId, cost);

        let earnings = destination.reward + Math.floor(Math.random() * 200);
        if (user.entertainment > 50) earnings = Math.floor(earnings * 1.2);

        if (!isSupreme) addCoins(senderId, earnings);

        user = getUser(senderId);
        user.stamina = Math.max(0, user.stamina - destination.staminaCost);
        saveUser(senderId, user);

        await sock.sendMessage(jid, {
            text:
                `✈️ *TRAVEL COMPLETE!*\n\n` +
                `📍 *Destination:* ${destination.name} ${destination.emoji}\n` +
                `💸 *Cost:* ${cost.toLocaleString()} coins\n${bonusText}\n` +
                `💵 *Earnings:* +${earnings.toLocaleString()} coins\n` +
                `⚡ *Stamina Used:* ${destination.staminaCost}\n\n` +
                `📈 *Profit:* ${(earnings - cost).toLocaleString()} coins`,
            edit: travelMsg.key
        });

        await ctx.react('✅');
    }
};