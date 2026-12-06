import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, saveUser, isSupremeId } from '../../lib/economy.js';
import { getItem, getUserAssets } from '../../lib/shopItems.js';
import { extractRawId } from '../../lib/utils.js';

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
        const isSupreme = isSupremeId(senderId);
        let user = getUser(senderId);

        const assets = getUserAssets(user.inventory, 'asset');
        if (assets.length === 0) return ctx.reply(`🔧 *Repair Shop*\n\nYou don't own any vehicles or properties.`);

        if (!user.conditions) user.conditions = {};

        let needsRepair = [];
        let totalCost = 0;

        for (const asset of assets) {
            const cond = user.conditions[asset] ?? 100;
            const newCond = Math.max(0, cond - (Math.floor(Math.random() * 5) + 1));
            user.conditions[asset] = newCond;

            if (newCond < 100) {
                const item = getItem(asset);
                const cost = Math.floor(item.price * 0.1 * (100 - newCond) / 100);
                needsRepair.push({ id: asset, name: item.name, condition: newCond, cost });
                totalCost += cost;
            }
        }
        saveUser(senderId, user);

        if (needsRepair.length === 0) return ctx.reply(`✅ *All items in perfect condition!*`);

        if (user.wallet < totalCost && !isSupreme) {
            let text = `🔧 *REPAIR SHOP*\n\n`;
            for (const r of needsRepair) {
                text += `▸ ${r.name}\n  🔧 Condition: ${r.condition}%\n  💰 Cost: ${r.cost.toLocaleString()}\n\n`;
            }
            text += `❌ *Need ${totalCost.toLocaleString()} coins.*`;
            return ctx.reply(text);
        }

        const repairMsg = await sock.sendMessage(jid, {
            text: `🔧 *REPAIR SHOP*\n\n🚗 Driving into workshop...`
        }, { quoted: m });
        await ctx.react('🔧');

        const stages = [
            '🚗 Driving into workshop...',
            `🔍 Inspecting ${needsRepair.length} item(s)...`,
            '🔧 Opening the hood...',
            '⚙️ Replacing parts...',
            '🎨 Polishing...',
            '💨 Test driving...',
            '✅ Quality check...'
        ];

        for (let i = 0; i < stages.length; i++) {
            await new Promise(r => setTimeout(r, 700 + i * 100));
            try {
                let text = `🔧 *REPAIRING...*\n\n${stages[i]}`;
                if (i >= 4) {
                    text += `\n\n📋 *Items:*\n`;
                    for (const r of needsRepair) {
                        text += `${i >= 6 ? '✅' : '⏳'} ${r.name}\n`;
                    }
                }
                await sock.sendMessage(jid, { text, edit: repairMsg.key });
            } catch (e) {}
        }

        if (!isSupreme) removeCoins(senderId, totalCost);
        user = getUser(senderId);
        for (const r of needsRepair) user.conditions[r.id] = 100;
        saveUser(senderId, user);

        let finalText = `🔧 *REPAIR COMPLETE!*\n\n✅ All items restored to 100%\n\n📋 *Repaired:*\n`;
        for (const r of needsRepair) finalText += `▸ ${r.name}\n`;
        finalText += `\n💰 *Total:* ${isSupreme ? '∞' : totalCost.toLocaleString()} coins`;

        await sock.sendMessage(jid, { text: finalText, edit: repairMsg.key });
        await ctx.react('✅');
    }
};