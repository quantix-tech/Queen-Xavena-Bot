import { getPrefix } from '../../lib/config.js';
import { getUser } from '../../lib/economy.js';
import { TASKS, getTaskProgress, getTaskCooldownLeft, applyTaskResult } from '../../lib/tasks.js';
import { extractRawId, isSupremeOwner } from '../../lib/utils.js';

export default {
    command: 'tasks',
    aliases: ['task', 'jobs'],
    description: 'Work on a task to earn more money',
    category: 'Economy',
    ownerOnly: false,
    usage: 'tasks [task_id]',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const isSupreme = await isSupremeOwner(m, sock);

        const taskId = args[0]?.toLowerCase();

        if (!taskId) {
            let text = `📋 *AVAILABLE TASKS*\n\n`;
            text += `_⚡ Stamina: ${user.stamina}/100_\n`;
            text += `_🎮 Entertainment: ${user.entertainment}/100_\n\n`;

            for (const t of Object.values(TASKS)) {
                const cd = getTaskCooldownLeft(senderId, t.id);
                const cdText = cd > 0 ? `⏳ _Ready in ${Math.ceil(cd / 60000)}m_` : '✅ _Ready_';
                const requires = t.requiredItem ? `(Need: ${t.requiredItem})` : '(Free)';
                text += `${t.emoji} *${t.name}*\n`;
                text += `  ▸ ID: \`${t.id}\`\n`;
                text += `  ▸ Pay: ${t.baseReward.toLocaleString()} coins ${requires}\n`;
                text += `  ▸ Stamina Cost: ${t.staminaCost}\n`;
                text += `  ▸ ${cdText}\n\n`;
            }
            text += `_Use \`${prefix}tasks <id>\` to work._`;
            return ctx.reply(text);
        }

        const task = TASKS[taskId];
        if (!task) return ctx.reply(`❌ Unknown task. Use \`${prefix}tasks\` to see all tasks.`);

        const progress = getTaskProgress(user, taskId);
        if (!progress.canDo) {
            return ctx.reply(`❌ *Task Failed*\n\n${progress.reason}\n\n_Buy items from \`${prefix}shop\` or use \`${prefix}rest\`._`);
        }

        const cd = getTaskCooldownLeft(senderId, taskId);
        if (cd > 0) {
            const mins = Math.ceil(cd / 60000);
            return ctx.reply(`⏳ *Cooldown Active*\n\nYou can do this task again in *${mins}m*.`);
        }

        if (!isSupreme) {
            // Import dynamically to add coins
            const { addCoins } = await import('../../lib/economy.js');
            addCoins(senderId, progress.reward);
        }
        
        applyTaskResult(senderId, taskId, progress.staminaCost);

        return ctx.reply(
            `✅ *Task Complete!*\n\n` +
            `${task.emoji} *${task.name}*\n` +
            `💰 *Earned:* ${isSupreme ? '∞' : progress.reward.toLocaleString()} coins\n` +
            `⚡ *Stamina Cost:* ${progress.staminaCost}\n\n` +
            `${progress.modifier < 1 ? '⚠️ _Low stamina/entertainment reduced your payout!_\n' : ''}` +
            `_Cooldown active. Come back later!_`
        );
    }
};