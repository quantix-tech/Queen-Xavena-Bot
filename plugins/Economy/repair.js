import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, saveUser } from '../../lib/economy.js';
import { getItem, getUserAssets } from '../../lib/shopItems.js';
import { extractRawId, isSupremeOwner } from '../../lib/utils.js';

export default {
    command: 'repair',
    aliases: ['fix', 'service'],
    description: 'Repair damaged vehicles and properties',
    category: 'Economy',
    ownerOnly: false,
    usage: 'repair',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        let user = getUser(senderId);
        const isSupreme = await isSupremeOwner(m, sock);

        // 1. Check for assets
        const assets = getUserAssets(user.inventory, 'asset');
        if (assets.length === 0) {
            return ctx.reply(`🔧 *Repair Shop*\n\nYou don't own any vehicles or properties to repair.`);
        }

        // 2. Initialize conditions
        if (!user.conditions) user.conditions = {};

        // 3. Degrade condition (wear & tear simulation)
        let needsRepair = [];
        let totalCost = 0;

        for (const asset of assets) {
            const currentCondition = user.conditions[asset] ?? 100;
            const newCondition = Math.max(0, currentCondition - (Math.floor(Math.random() * 5) + 1));
            user.conditions[asset] = newCondition;

            if (newCondition < 100) {
                const item = getItem(asset);
                const repairCost = Math.floor(item.price * 0.1 * (100 - newCondition) / 100);
                needsRepair.push({
                    id: asset,
                    name: item.name,
                    condition: newCondition,
                    cost: repairCost
                });
                totalCost += repairCost;
            }
        }

        saveUser(senderId, user);

        if (needsRepair.length === 0) {
            return ctx.reply(`✅ *All vehicles are in perfect condition!*\n\n_Nothing needs repair._`);
        }

        // 4. Check funds
        if (user.wallet < totalCost && !isSupreme) {
            let text = `🔧 *REPAIR SHOP*\n\n`;
            for (const r of needsRepair) {
                text += `▸ *${r.name}*\n`;
                text += `  🔧 Condition: ${r.condition}%\n`;
                text += `  💰 Repair Cost: ${r.cost.toLocaleString()} coins\n\n`;
            }
            text += `━━━━━━━━━━━━━━\n`;
            text += `❌ *You need ${totalCost.toLocaleString()} coins to repair all items.*\n\n`;
            text += `_Use \`${prefix}withdraw\` or \`${prefix}sell\` to get more coins._`;
            return ctx.reply(text);
        }

        // 5. Start the animated repair process
        const repairMsg = await sock.sendMessage(jid, {
            text: `🔧 *REPAIR SHOP*\n\n🚗 Driving into the workshop...`
        }, { quoted: m });

        await ctx.react('🔧');

        // 6. Animated stages (live edit) - feels like a mechanic inspecting
        const stages = [
            `🚗 Driving into the workshop...`,
            `🔍 Mechanic inspecting ${needsRepair.length} item(s)...`,
            `🔧 Opening the hood...`,
            `⚙️ Replacing worn parts...`,
            `🎨 Polishing and cleaning...`,
            `💨 Test driving...`,
            `✅ Final quality check...`,
            `🎉 All done!`
        ];

        for (let i = 0; i < stages.length; i++) {
            const delay = 800 + (i * 100);
            await new Promise(r => setTimeout(r, delay));
            try {
                let text = `🔧 *REPAIR SHOP*\n\n`;
                text += `_Repairing ${needsRepair.length} item(s)..._\n\n`;
                text += `${stages[i]}`;

                // Show individual item progress in the final stages
                if (i >= 4) {
                    text += `\n\n📋 *Items:*\n`;
                    for (const r of needsRepair) {
                        const emoji = i >= 6 ? '✅' : '⏳';
                        text += `${emoji} ${r.name} (${r.condition}% → 100%)\n`;
                    }
                }

                await sock.sendMessage(jid, {
                    text: text,
                    edit: repairMsg.key
                });
            } catch (e) {}
        }

        // 7. Execute payment
        if (!isSupreme) removeCoins(senderId, totalCost);

        user = getUser(senderId);
        for (const r of needsRepair) {
            user.conditions[r.id] = 100;
        }
        saveUser(senderId, user);

        // 8. Final edited message
        let finalText = `🔧 *REPAIR COMPLETE!*\n\n`;
        finalText += `✅ *All items restored to 100% condition!*\n\n`;
        finalText += `📋 *Repaired:*\n`;
        for (const r of needsRepair) {
            finalText += `▸ ${r.name} (${r.condition}% → 100%)\n`;
        }
        finalText += `\n💰 *Total Paid:* ${isSupreme ? '∞' : totalCost.toLocaleString()} coins\n`;
        finalText += `_Your vehicles are ready for the road._`;

        await sock.sendMessage(jid, {
            text: finalText,
            edit: repairMsg.key
        });

        await ctx.react('✅');
    }
};