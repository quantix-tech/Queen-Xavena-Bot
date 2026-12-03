import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addCoins } from '../../lib/economy.js';
import { isSupremeOwner, extractRawId } from '../../lib/utils.js';

export default {
    command: 'give',
    aliases: ['transfer'],
    description: 'Transfer coins to another user',
    category: 'Economy',
    ownerOnly: false,
    usage: 'give @user <amount>',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        
        let targetJid = null;
        if (m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.length > 0) {
            targetJid = m.message.extendedTextMessage.contextInfo.mentionedJid[0];
        } else if (ctx.quoted) {
            targetJid = ctx.quoted.sender;
        }

        if (!targetJid) {
            return ctx.reply(`💸 *Transfer*\n\nUsage: \`${getPrefix()}give @user <amount>\``);
        }

        const targetId = extractRawId(targetJid);
        if (targetId === senderId) {
            return ctx.reply('❌ You cannot gift yourself.');
        }

        const amount = parseInt(args[args.length - 1]);
        if (isNaN(amount) || amount <= 0) {
            return ctx.reply('❌ Please provide a valid amount.');
        }

        const isSupreme = await isSupremeOwner(m, sock);
        const senderUser = getUser(senderId);

        if (!isSupreme && senderUser.wallet < amount) {
            return ctx.reply(`❌ You don't have enough coins.\n*Your Wallet:* ${senderUser.wallet.toLocaleString()}`);
        }

        if (!isSupreme) removeCoins(senderId, amount);
        addCoins(targetId, amount);

        return ctx.reply(`✅ *Transfer Successful!*\n\n📤 *From:* @${senderId}\n📥 *To:* @${targetId}\n💰 *Amount:* ${amount.toLocaleString()} coins`, {
            mentions: [m.key.participant || m.key.remoteJid, targetJid]
        });
    }
};