import { getUser, addCoins, removeCoins } from './economy.js';
import { getItem, getUserAssets } from './shopItems.js';

const TRAVEL_DESTINATIONS = [
    { name: 'Local Mall', baseCost: 50, reward: 100, emoji: '🛍️' },
    { name: 'Beach Resort', baseCost: 150, reward: 300, emoji: '🏖️' },
    { name: 'Mountain Lodge', baseCost: 300, reward: 600, emoji: '⛰️' },
    { name: 'Luxury Cruise', baseCost: 1000, reward: 2000, emoji: '🚢' },
    { name: 'Private Island Trip', baseCost: 5000, reward: 10000, emoji: '🏝️' }
];

// Vehicle comfort bonus (reduces travel cost)
const VEHICLE_BONUS = {
    bicycle: 0.10,
    keke: 0.15,
    bike: 0.20,
    corolla: 0.25,
    camry: 0.30,
    benz: 0.40,
    porsche: 0.50,
    lambo: 0.60,
    bugatti: 0.75
};

export async function travel(userId) {
    const user = getUser(userId);
    const cars = getUserAssets(user.inventory, 'asset').filter(id => VEHICLE_BONUS[id]);
    
    // Calculate best car bonus
    let bestBonus = 0;
    let bestCarName = null;
    for (const car of cars) {
        if (VEHICLE_BONUS[car] > bestBonus) {
            bestBonus = VEHICLE_BONUS[car];
            bestCarName = getItem(car).name;
        }
    }

    const destination = TRAVEL_DESTINATIONS[Math.floor(Math.random() * TRAVEL_DESTINATIONS.length)];
    let cost = destination.baseCost;
    let bonusText = '';
    
    if (bestCarName) {
        const discount = Math.floor(cost * bestBonus);
        cost -= discount;
        bonusText = `\n🚗 *Comfort (${bestCarName}):* -${discount.toLocaleString()} coins`;
    } else {
        // No car penalty: pay transport
        const transport = Math.floor(cost * 0.20);
        cost += transport;
        bonusText = `\n🚌 *No car, paid transport:* +${transport.toLocaleString()} coins`;
    }

    if (user.wallet < cost) {
        return {
            success: false,
            message: `❌ *You can't afford this trip.*\n\n📍 *Destination:* ${destination.name} ${destination.emoji}\n💰 *Cost:* ${cost.toLocaleString()} coins\n👛 *Wallet:* ${user.wallet.toLocaleString()}`
        };
    }

    removeCoins(userId, cost);
    const earnings = destination.reward + Math.floor(Math.random() * 200);
    addCoins(userId, earnings);

    return {
        success: true,
        message: `✈️ *Travel Complete!*\n\n📍 *Destination:* ${destination.name} ${destination.emoji}\n💸 *Travel Cost:* ${cost.toLocaleString()} coins${bonusText}\n💵 *Earnings:* +${earnings.toLocaleString()} coins\n\n📈 *Profit:* ${(earnings - cost).toLocaleString()} coins`
    };
}