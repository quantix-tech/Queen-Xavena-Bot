import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser, removeCoins, addCoins, removeItem, isSupremeId } from '../../lib/economy.js';
import { extractRawId, getRealJid, getGroupMetadata } from '../../lib/utils.js';

export default {
    command: 'rob',
    aliases: ['steal'],
    description: 'Attempt to rob another user',
    category: 'Economy',
    ownerOnly: false,
    usage: 'rob @user',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderJid = m.key.participant || m.key.remoteJid;
        const senderId = extractRawId(senderJid);
        const isSupreme = isSupremeId(senderId);

        let targetJid = null;
        if (m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.length > 0) {
            targetJid = m.message.extendedTextMessage.contextInfo.mentionedJid[0];
        } else if (ctx.quoted) {
            targetJid = ctx.quoted.sender;
        }

        if (!targetJid) return ctx.reply(`🦹 *Robbery*\n\nUsage: \`${prefix}rob @user\``);

        const targetId = extractRawId(targetJid);
        if (targetId === senderId) return ctx.reply('❌ You cannot rob yourself.');
        const botId = extractRawId(sock.user.id);
        if (targetId === botId) return ctx.reply('❌ You cannot rob the bot.');

        // Resolve names
        let targetName = targetId;
        if (jid.endsWith('@g.us')) {
            try {
                const metadata = await getGroupMetadata(sock, jid);
                const targetReal = await getRealJid(targetJid, sock);
                const targetP = metadata.participants.find(p =>
                    extractRawId(p.id) === targetId ||
                    extractRawId(p.id) === targetReal ||
                    (p.phoneNumber && extractRawId(p.phoneNumber) === targetId) ||
                    (p.phoneNumber && extractRawId(p.phoneNumber) === targetReal) ||
                    (p.lid && extractRawId(p.lid) === targetId) ||
                    (p.lid && extractRawId(p.lid) === targetReal)
                );
                if (targetP?.notify || targetP?.name) {
                    targetName = targetP.notify || targetP.name;
                }
            } catch (e) {}
        }

        let senderUser = getUser(senderId);
        const targetUser = getUser(targetId);

        if (targetUser.wallet < 100) {
            return ctx.reply(`🕵️ *Target is broke!*\n\n${targetName} only has ${targetUser.wallet} coins. Not worth it.`);
        }

        // Animation
        const robMsg = await sock.sendMessage(jid, {
            text: `🦹 *ROBBERY...*\n\n🌃 Scouting ${targetName}...`
        }, { quoted: m });

        await ctx.react('🦹');

        const stages = [
            `🌃 Scouting ${targetName}...`,
            `🥷 Sneaking up...`,
            `🔓 Picking the lock...`,
            `💥 Grabbing the cash...`,
            `🏃 Running away...`
        ];

        for (let i = 0; i < stages.length; i++) {
            await new Promise(r => setTimeout(r, 800 + i * 100));
            try {
                await sock.sendMessage(jid, { text: `🦹 *ROBBERY...*\n\n${stages[i]}`, edit: robMsg.key });
            } catch (e) {}
        }

        // Shield check
        if (targetUser.inventory['shield'] && targetUser.inventory['shield'] > 0) {
            removeItem(targetId, 'shield');
            const penalty = isSupreme ? 0 : Math.floor(senderUser.wallet * 0.10);
            if (!isSupreme && penalty > 0) removeCoins(senderId, penalty);

            senderUser = getUser(senderId);
            senderUser.losses += 1;
            saveUser(senderId, senderUser);

            await sock.sendMessage(jid, {
                text: `🛡️ *ROBBERY FAILED!*\n\n${targetName} had a *Shield* which blocked your attempt!\n\n💸 *Penalty:* -${penalty.toLocaleString()} coins\n🛡️ *Shield:* destroyed`,
                edit: robMsg.key
            });
            return ctx.react('❌');
        }

        const hasClover = senderUser.inventory['clover'] && senderUser.inventory['clover'] > 0;
        const successRate = hasClover ? 0.55 : 0.40;
        const isSuccess = Math.random() < successRate;

        if (isSuccess) {
            const stealPercent = Math.random() * (0.25 - 0.10) + 0.10;
            let stolenAmount = Math.min(Math.floor(targetUser.wallet * stealPercent), 5000);
            if (stolenAmount < 10) stolenAmount = 10;

            removeCoins(targetId, stolenAmount);
            if (!isSupreme) addCoins(senderId, stolenAmount);

            senderUser = getUser(senderId);
            senderUser.wins += 1;
            saveUser(senderId, senderUser);

            await sock.sendMessage(jid, {
                text: `🦹 *ROBBERY SUCCESSFUL!*\n\n💰 *Stolen:* ${stolenAmount.toLocaleString()} coins\n👤 *From:* ${targetName}${hasClover ? '\n🍀 _Clover bonus applied!_ ' : ''}`,
                edit: robMsg.key
            });
            return ctx.react('✅');
        } else {
            const penalty = isSupreme ? 0 : Math.floor(senderUser.wallet * 0.10);
            if (!isSupreme && penalty > 0) removeCoins(senderId, penalty);

            senderUser = getUser(senderId);
            senderUser.losses += 1;
            saveUser(senderId, senderUser);

            await sock.sendMessage(jid, {
                text: `🚨 *ROBBERY FAILED!*\n\n${targetName} caught you!\n\n💸 *Penalty:* -${penalty.toLocaleString()} coins`,
                edit: robMsg.key
            });
            return ctx.react('❌');
        }
    }
};