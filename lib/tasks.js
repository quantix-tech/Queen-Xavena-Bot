import { getUser, addCoins, saveUser } from './economy.js';
import { getItem } from './shopItems.js';

export const TASKS = {
    delivery: {
        id: 'delivery',
        name: 'Delivery Run',
        requiredItem: null,
        baseReward: 50,
        scaling: 0,
        cooldown: 30 * 60 * 1000,
        emoji: '🚚',
        staminaCost: 10
    },
    social_media: {
        id: 'social_media',
        name: 'Social Media Manager',
        requiredItem: 'phone',
        baseReward: 150,
        scaling: 50,
        cooldown: 45 * 60 * 1000,
        emoji: '📱',
        staminaCost: 15
    },
    coding: {
        id: 'coding',
        name: 'Freelance Coding',
        requiredItem: 'laptop',
        baseReward: 300,
        scaling: 150,
        cooldown: 60 * 60 * 1000,
        emoji: '💻',
        staminaCost: 25
    },
    business: {
        id: 'business',
        name: 'Run Business',
        requiredItem: 'kiosk',
        baseReward: 800,
        scaling: 400,
        cooldown: 2 * 60 * 60 * 1000,
        emoji: '🏪',
        staminaCost: 40
    },
    real_estate: {
        id: 'real_estate',
        name: 'Real Estate Deal',
        requiredItem: 'duplex',
        baseReward: 2500,
        scaling: 1000,
        cooldown: 4 * 60 * 60 * 1000,
        emoji: '🏙️',
        staminaCost: 60
    }
};

export function getTaskProgress(user, taskId) {
    const task = TASKS[taskId];
    if (!task) return null;

    const inventory = user.inventory || {};

    // 1. Check required item
    if (task.requiredItem && (!inventory[task.requiredItem] || inventory[task.requiredItem] <= 0)) {
        return {
            canDo: false,
            reason: `You need a *${getItem(task.requiredItem).name}* to do this task.`
        };
    }

    // 2. Check stamina
    if ((user.stamina || 0) < task.staminaCost) {
        return {
            canDo: false,
            reason: `You are too tired. Need ${task.staminaCost} stamina, you have ${user.stamina}.`
        };
    }

    // 3. Calculate reward with scaling
    const count = task.requiredItem ? (inventory[task.requiredItem] || 0) : 1;
    let reward = task.baseReward + (count - 1) * task.scaling;

    // 4. Stamina / entertainment modifiers (max -50% penalty)
    let modifier = 1.0;
    if (user.stamina < 30) modifier -= 0.30;
    if (user.entertainment < 30) modifier -= 0.20;
    if (modifier < 0.5) modifier = 0.5;

    reward = Math.floor(reward * modifier);

    return {
        canDo: true,
        reward,
        count,
        modifier,
        staminaCost: task.staminaCost
    };
}

export function applyTaskResult(userId, taskId, staminaCost) {
    const user = getUser(userId);
    if (!user.taskCooldowns) user.taskCooldowns = {};
    user.taskCooldowns[taskId] = Date.now();
    user.stamina = Math.max(0, (user.stamina || 0) - staminaCost);
    saveUser(userId, user);
}

export function getTaskCooldownLeft(userId, taskId) {
    const user = getUser(userId);
    if (!user.taskCooldowns || !user.taskCooldowns[taskId]) return 0;
    const task = TASKS[taskId];
    const elapsed = Date.now() - user.taskCooldowns[taskId];
    return Math.max(0, task.cooldown - elapsed);
}