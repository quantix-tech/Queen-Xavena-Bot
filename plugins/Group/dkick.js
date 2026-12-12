import { getGroupMetadata, isSenderAdmin, isBotAdmin, extractRawId } from '../../lib/utils.js';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'dkick',
    aliases: ['kickdel', 'silentkick', 'vanish'],
    description: 'Deletes a user\'s message and kicks them from the group',
    category: 'Group',
    ownerOnly: false,
    usage: 'dkick (reply to target)',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const prefix = getPrefix();

        // 1. Must be a group
        if (!jid.endsWith('@g.us')) {
            return ctx.reply('❌ This command only works in groups.');
        }

        // 2. MUST be a reply
        if (!ctx.quoted) {
            return ctx.reply(`🥾 *Delete & Kick*\n\nYou must **reply** to the message of the user you want to delete and kick.\n\nUsage: Reply to their message with \`${prefix}dkick\``);
        }

        const targetJid = ctx.quoted.sender;
        const targetId = extractRawId(targetJid);
        
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const botId = extractRawId(sock.user.id);

        // 3. Basic Safety Checks
        if (targetId === senderId) return ctx.reply('❌ You cannot kick yourself.');
        if (targetId === botId) return ctx.reply('❌ You cannot kick me.');

        try {
            const metadata = await getGroupMetadata(sock, jid);

            // 4. Check Bot Permissions
            const isBot = await isBotAdmin(sock, jid, metadata);
            if (!isBot) return ctx.reply('❌ I need to be an admin to delete messages and kick users.');

            // 5. Check Sender Permissions
            const isSender = await isSenderAdmin(sock, jid, m.key.participant, metadata);
            if (!isSender) return ctx.reply('❌ Only group admins can use this command.');

            // 6. Find Target in Metadata to check if they are the group creator
            const targetParticipant = metadata.participants.find(p => 
                extractRawId(p.id) === targetId || 
                (p.phoneNumber && extractRawId(p.phoneNumber) === targetId)
            );

            if (targetParticipant?.admin === 'superadmin') {
                return ctx.reply('❌ I cannot kick the group creator.');
            }

            // ─── EXECUTION ───
            
            // 7. Delete the quoted message
            try {
                await sock.sendMessage(jid, { delete: ctx.quoted.key });
            } catch (delErr) {
                console.error('[dkick] Failed to delete target message:', delErr.message);
                // We continue to kick even if the message deletion fails
            }

            // 8. Kick the user
            await sock.groupParticipantsUpdate(jid, [targetParticipant?.id || targetJid], 'remove');

        } catch (err) {
            console.error('[dkick] Error:', err);
            await ctx.reply(`❌ Failed to execute: ${err.message}`);
        }
    }
};