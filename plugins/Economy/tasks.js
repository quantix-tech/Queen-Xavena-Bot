import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, saveUser } from '../../lib/economy.js';
import { TASKS, getTaskProgress, getTaskCooldownLeft } from '../../lib/tasks.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'tasks',
    aliases: ['task', 'jobs'],
    description: 'Work on a task to earn money',
    category: 'Economy',
    ownerOnly: false,
    usage: 'tasks [task_id]',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const taskId = args[0]?.toLowerCase();

        if (!taskId) {
            let text = `📋 *AVAILABLE TASKS*\n\n_⚡ Stamina: ${user.stamina}/100_\n_🎮 Entertainment: ${user.entertainment}/100_\n\n`;
            for (const t of Object.values(TASKS)) {
                const cd = getTaskCooldownLeft(senderId, t.id);
                const cdText = cd > 0 ? `⏳ ${Math.ceil(cd / 60000)}m` : '✅ Ready';
                text += `${t.emoji} *${t.name}* (\`${t.id}\`)\n  💰 ${t.baseReward.toLocaleString()} | ⚡ ${t.staminaCost} | ${cdText}\n\n`;
            }
            text += `Use \`${prefix}tasks <id>\`.`;
            return ctx.reply(text);
        }

        const task = TASKS[taskId];
        if (!task) return ctx.reply(`❌ Unknown task. Use \`${prefix}tasks\`.`);

        const progress = getTaskProgress(user, taskId);
        if (!progress.canDo) return ctx.reply(`❌ *Task Failed*\n\n${progress.reason}`);

        const cd = getTaskCooldownLeft(senderId, taskId);
        if (cd > 0) return ctx.reply(`⏳ Cooldown: ${Math.ceil(cd / 60000)}m.`);

        const taskMsg = await sock.sendMessage(jid, {
            text: `${task.emoji} *WORKING ON ${task.name}...*\n\n🔄 Starting...`
        }, { quoted: m });

        await ctx.react(task.emoji);

        const stages = [
            '🔄 Starting...',
            '📋 Getting to work...',
            '💪 Working hard...',
            '🎯 Almost done...',
            '💰 Collecting payment...'
        ];

        for (let i = 0; i < stages.length; i++) {
            await new Promise(r => setTimeout(r, 700 + i * 100));
            try {
                await sock.sendMessage(jid, { text: `${task.emoji} *WORKING...*\n\n${stages[i]}`, edit: taskMsg.key });
            } catch (e) {}
        }

        if (!isSupremeCheck(senderId)) addCoins(senderId, progress.reward);

        const updated = getUser(senderId);
        if (!updated.taskCooldowns) updated.taskCooldowns = {};
        updated.taskCooldowns[taskId] = Date.now();
        updated.stamina = Math.max(0, updated.stamina - progress.staminaCost);
        saveUser(senderId, updated);

        await sock.sendMessage(jid, {
            text: `✅ *TASK COMPLETE!*\n\n${task.emoji} ${task.name}\n💰 *Earned:* ${progress.reward.toLocaleString()} coins\n⚡ *Stamina:* -${progress.staminaCost}${progress.modifier < 1 ? '\n⚠️ _Low stamina reduced payout._' : ''}`,
            edit: taskMsg.key
        });

        await ctx.react('✅');
    }
};

function isSupremeCheck(id) {
    const { isSupremeId } = require('../../lib/economy.js');
    return isSupremeId(id);
}