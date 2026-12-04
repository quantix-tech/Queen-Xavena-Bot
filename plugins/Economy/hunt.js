import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, saveUser } from '../../lib/economy.js';
import { extractRawId, isSupremeOwner } from '../../lib/utils.js';
import { getItem } from '../../lib/shopItems.js';

const HUNT_STEPS = 8;
const HUNT_ANIMALS = ['🐗', '🦌', '🐺', '🦊', '🐻', '🐊'];

// Weapon scaling — better weapon = higher reward & rarer animals
const WEAPONS = {
    knife: { name: '🔪 Knife', tier: 1, minReward: 100, maxReward: 300 },
    rifle: { name: '🔫 Rifle', tier: 2, minReward: 300, maxReward: 800 },
    sniper: { name: '🎯 Sniper', tier: 3, minReward: 800, maxReward: 2000 },
    bow: { name: '🏹 Bow', tier: 2, minReward: 200, maxReward: 600 }
};

export default {
    command: 'hunt',
    aliases: ['hunting'],
    description: 'Hunt animals for coins (requires a weapon)',
    category: 'Economy',
    ownerOnly: false,
    usage: 'hunt',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        let user = getUser(senderId);
        const isSupreme = await isSupremeOwner(m, sock);

        // 1. Check for a weapon
        const ownedWeapons = Object.keys(user.inventory || {}).filter(id => WEAPONS[id] && user.inventory[id] > 0);
        if (ownedWeapons.length === 0 && !isSupreme) {
            return ctx.reply(`🏹 *Hunting Grounds*\n\nYou don't have a weapon!\n\nBuy one from \`${prefix}shop\`:\n▸ 🔪 Knife (1,500)\n▸ 🏹 Bow (3,000)\n▸ 🔫 Rifle (8,000)\n▸ 🎯 Sniper (20,000)`);
        }

        // 2. Check stamina
        const staminaCost = 15;
        if (user.stamina < staminaCost && !isSupreme) {
            return ctx.reply(`⚡ *Too tired!*\n\nYou need ${staminaCost} stamina to hunt. You have ${user.stamina}.\n\n_Use \`${prefix}rest\` to recover._`);
        }

        // 3. Pick the best weapon
        let bestWeapon = isSupreme ? 'sniper' : ownedWeapons.sort((a, b) => WEAPONS[b].tier - WEAPONS[a].tier)[0];
        const weapon = WEAPONS[bestWeapon];

        // 4. Start the animation message
        const huntMsg = await sock.sendMessage(jid, {
            text: `🏹 *HUNTING...*\n\n🔍 Tracking prey...\n\n[ ❓ | ❓ | ❓ ]`
        }, { quoted: m });

        await ctx.react('🏹');

        // 5. Animated search (live edit)
        for (let i = 0; i < HUNT_STEPS; i++) {
            const randomAnimal = HUNT_ANIMALS[Math.floor(Math.random() * HUNT_ANIMALS.length)];
            const delay = 100 + (i * 30);
            await new Promise(r => setTimeout(r, delay));
            try {
                await sock.sendMessage(jid, {
                    text: `🏹 *HUNTING...*\n\n🔍 Tracking ${randomAnimal}...\n\n[ ${randomAnimal} | ${randomAnimal} | ${randomAnimal} ]`,
                    edit: huntMsg.key
                });
            } catch (e) {}
        }

        // 6. Final outcome
        const caughtAnimal = HUNT_ANIMALS[Math.floor(Math.random() * HUNT_ANIMALS.length)];
        const reward = Math.floor(Math.random() * (weapon.maxReward - weapon.minReward + 1)) + weapon.minReward;
        const isMissed = Math.random() < 0.15; // 15% chance to miss

        if (isMissed) {
            user.stamina = Math.max(0, user.stamina - staminaCost);
            saveUser(senderId, user);

            await sock.sendMessage(jid, {
                text: `🏹 *HUNTING...*\n\n💨 *MISSED!*\n\nYou tracked a ${caughtAnimal} but it escaped.\n⚡ *Stamina Lost:* ${staminaCost}`,
                edit: huntMsg.key
            });
            return ctx.react('❌');
        }

        if (!isSupreme) addCoins(senderId, reward);
        user = getUser(senderId);
        user.stamina = Math.max(0, user.stamina - staminaCost);
        saveUser(senderId, user);

        await sock.sendMessage(jid, {
            text: `🏹 *HUNTING...*\n\n🎯 *CAUGHT A ${caughtAnimal}!*\n\n🔫 *Weapon:* ${weapon.name}\n💰 *Reward:* +${isSupreme ? '∞' : reward.toLocaleString()} coins\n⚡ *Stamina Used:* ${staminaCost}`,
            edit: huntMsg.key
        });

        await ctx.react('✅');
    }
};