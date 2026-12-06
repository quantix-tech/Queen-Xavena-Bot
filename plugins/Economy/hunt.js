import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, saveUser, isSupremeId } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

const HUNT_ANIMALS = ['🐗', '🦌', '🐺', '🦊', '🐻', '🐊', '🦁', '🐅'];
const WEAPONS = {
    knife:  { name: '🔪 Knife',         tier: 1, minReward: 100, maxReward: 300  },
    bow:    { name: '🏹 Bow',           tier: 2, minReward: 200, maxReward: 600  },
    rifle:  { name: '🔫 Rifle',         tier: 2, minReward: 300, maxReward: 800  },
    sniper: { name: '🎯 Sniper Rifle',  tier: 3, minReward: 800, maxReward: 2000 }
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
        const isSupreme = isSupremeId(senderId);
        const user = getUser(senderId);

        const ownedWeapons = Object.keys(user.inventory || {}).filter(id => WEAPONS[id] && user.inventory[id] > 0);

        if (ownedWeapons.length === 0 && !isSupreme) {
            return ctx.reply(`🏹 *Hunting Grounds*\n\nYou don't have a weapon!\n\nBuy from \`${prefix}shop\`:\n▸ 🔪 Knife (1,500)\n▸ 🏹 Bow (3,000)\n▸ 🔫 Rifle (8,000)\n▸ 🎯 Sniper (20,000)`);
        }

        if (user.stamina < 15 && !isSupreme) {
            return ctx.reply(`⚡ *Too tired!*\n\nYou need 15 stamina. You have ${user.stamina}.\n\n_Use \`${prefix}rest\`._`);
        }

        let bestWeapon = isSupreme && ownedWeapons.length === 0
            ? 'sniper'
            : ownedWeapons.sort((a, b) => WEAPONS[b].tier - WEAPONS[a].tier)[0];
        const weapon = WEAPONS[bestWeapon];

        const huntMsg = await sock.sendMessage(jid, {
            text: `🏹 *HUNTING...*\n\n🌲 Entering the forest...`
        }, { quoted: m });

        await ctx.react('🏹');

        const stages = [
            '🌲 Entering the forest...',
            '👣 Following animal tracks...',
            '🤫 Hiding behind bushes...',
            '🎯 Aiming at prey...',
            '💥 FIRING!'
        ];

        for (let i = 0; i < stages.length; i++) {
            await new Promise(r => setTimeout(r, 800 + i * 100));
            try {
                await sock.sendMessage(jid, { text: `🏹 *HUNTING...*\n\n${stages[i]}`, edit: huntMsg.key });
            } catch (e) {}
        }

        const caughtAnimal = HUNT_ANIMALS[Math.floor(Math.random() * HUNT_ANIMALS.length)];
        const reward = Math.floor(Math.random() * (weapon.maxReward - weapon.minReward + 1)) + weapon.minReward;
        const isMissed = Math.random() < 0.15;

        if (isMissed) {
            const u1 = getUser(senderId);
            u1.stamina = Math.max(0, u1.stamina - 15);
            saveUser(senderId, u1);
            await sock.sendMessage(jid, {
                text: `🏹 *HUNTING...*\n\n💨 *MISSED!*\n\nYou tracked a ${caughtAnimal} but it escaped.\n🔫 *Weapon:* ${weapon.name}\n⚡ *Stamina:* -15`,
                edit: huntMsg.key
            });
            return ctx.react('❌');
        }

        if (!isSupreme) addCoins(senderId, reward);

        const updated = getUser(senderId);
        updated.stamina = Math.max(0, updated.stamina - 15);
        updated.wins += 1;
        saveUser(senderId, updated);

        await sock.sendMessage(jid, {
            text: `🏹 *HUNTING...*\n\n🎯 *CAUGHT A ${caughtAnimal}!*\n\n🔫 *Weapon:* ${weapon.name}\n💰 *Reward:* +${isSupreme ? '∞' : reward.toLocaleString()} coins\n⚡ *Stamina:* -15`,
            edit: huntMsg.key
        });

        await ctx.react('✅');
    }
};