import { getPrefix } from '../../lib/config.js';
import { initThemePatches, uploadWallpaper } from '../../lib/themePatch.js';
import { isBotAdmin } from '../../lib/utils.js';

export default {
    command: 'gcwallpaper',
    aliases: ['setwall', 'groupwallpaper'],
    description: 'Set a custom chat wallpaper for the group',
    category: 'Group',
    ownerOnly: true,
    usage: 'gcwallpaper (reply to an image)',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;

        if (!jid.endsWith('@g.us')) {
            return ctx.reply('❌ This command only works in groups.');
        }

        // 1. Apply the proto and media patches
        initThemePatches();

        // 2. Get the image from the replied message
        if (!ctx.quoted || ctx.quoted.type !== 'imageMessage') {
            return ctx.reply(`🖼️ *Group Wallpaper*\n\nReply to an image with \`${prefix}gcwallpaper\` to set it as the group's chat background.`);
        }

        // 3. Admin check
        try {
            const admin = await isBotAdmin(sock, jid);
            if (!admin) {
                return ctx.reply(`❌ *Admin Required*\n\nWhatsApp requires the bot to be an admin to change the group wallpaper.`);
            }
        } catch (e) {
            console.warn('[gcwallpaper] Admin check failed:', e.message);
        }

        await ctx.react('⏳');

        try {
            // 4. Download the image
            const media = await ctx.getMedia();
            if (!media || !media.buffer) {
                throw new Error('Could not download the image. Try again.');
            }

            // 5. Upload as a wallpaper image
            await ctx.reply('☁️ _Uploading wallpaper..._');
            const uploadInfo = await uploadWallpaper(sock, media.buffer);

            if (!uploadInfo?.directPath) {
                throw new Error('Upload succeeded but server returned no direct path.');
            }

            // 6. Send the protocol message
            await ctx.reply('🎨 _Applying wallpaper..._');
            
            await sock.relayMessage(jid, {
                protocolMessage: {
                    type: 34,
                    chatThemeSetting: {
                        settingTimestampMs: Date.now(),
                        colorSchemeId: 'Default-Blue@Minimal',
                        customImage: {
                            directPath: uploadInfo.directPath,
                            mediaKey: uploadInfo.mediaKey,
                            fileEncSha256: uploadInfo.fileEncSha256,
                            fileSha256: uploadInfo.fileSha256,
                            fileLength: uploadInfo.fileLength,
                            dimLevel: 0
                        }
                    }
                }
            }, { additionalAttributes: { type: 'media' } });

            await ctx.reply('✅ *Wallpaper Set!*\n\n_Note: WhatsApp shared wallpapers require beta support. If it doesn\'t show, your client may not have the feature yet._');
            await ctx.react('✅');

        } catch (err) {
            console.error('[gcwallpaper]', err);
            await ctx.react('❌');
            await ctx.reply(`❌ Failed: ${err.message}`);
        }
    }
};