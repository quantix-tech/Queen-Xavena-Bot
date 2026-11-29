import { getPrefix } from '../../lib/config.js';

export default {
    command: 'getgcpp',
    aliases: ['gcpp', 'grouppp', 'getgrouppp'],
    description: 'Fetch the group profile picture',
    category: 'Group',
    ownerOnly: false,
    usage: 'getgcpp',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;

        if (!jid.endsWith('@g.us')) {
            return ctx.reply('❌ This command only works in groups.');
        }

        await ctx.react('⏳');

        try {
            // Fetch the high-res group profile picture
            let ppUrl;
            try {
                ppUrl = await sock.profilePictureUrl(jid, 'image');
            } catch (err) {
                // If it throws, it means no PP exists
                await ctx.react('❌');
                return ctx.reply('❌ This group does not have a custom profile picture set.');
            }

            if (!ppUrl) {
                await ctx.react('❌');
                return ctx.reply('❌ This group does not have a custom profile picture set.');
            }

            // Get group metadata to include the group name in the caption
            const metadata = await sock.groupMetadata(jid);
            const groupName = metadata.subject || 'Group';

            // Send the image
            await sock.sendMessage(jid, {
                image: { url: ppUrl },
                caption: `📸 *Group Profile Picture*\n\n👥 *Group:* ${groupName}`
            }, { quoted: m });

            await ctx.react('✅');

        } catch (err) {
            console.error('[getgcpp]', err.message);
            await ctx.react('❌');
            await ctx.reply(`❌ Failed to fetch group PP.\n_Error: ${err.message}_`);
        }
    }
};