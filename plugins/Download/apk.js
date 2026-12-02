import { searchAndDownload } from '../../lib/apkDownloader.js';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'apk',
    aliases: ['downloadapk'],
    description: 'Download an Android APK from the official web',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'apk <app name>',

    async execute(sock, m, args, ctx) {
        const query = args.join(' ');
        if (!query) return ctx.reply(`📥 *APK Downloader*\n\nUsage: \`${getPrefix()}apk <app name>\``);

        // 1. Send the initial "searching" message
        const statusMsg = await sock.sendMessage(m.key.remoteJid, { text: `🔍 Searching APKPure for *${query}*...` }, { quoted: m });

        const updateStatus = async (providerName) => {
            try {
                await sock.sendMessage(m.key.remoteJid, { 
                    text: `🔍 Searching ${providerName}...`, 
                    edit: statusMsg.key 
                });
            } catch (e) {}
        };

        try {
            // 2. Run the multi-provider search
            const result = await searchAndDownload(query, updateStatus);

            // 3. Edit the message to "Found" and send the file
            await sock.sendMessage(m.key.remoteJid, {
                text: `✅ Found on *${result.provider}*!\n\n📱 *App:* ${result.name}\n📦 *Package:* ${result.package}\n📁 *Size:* ${result.size}\n\n_Uploading file..._`,
                edit: statusMsg.key
            });

            // 4. Send the actual APK file
            await sock.sendMessage(m.key.remoteJid, {
                document: result.buffer,
                fileName: `${result.name.replace(/[^a-zA-Z0-9]/g, '_')}.apk`,
                mimetype: 'application/vnd.android.package-archive',
                caption: `📱 *${result.name}*\n\n> Downloaded via ${result.provider}`
            }, { quoted: m });

            await ctx.react('✅');

        } catch (err) {
            console.error('[apk]', err);
            await ctx.react('❌');
            
            // Edit the message to show failure
            await sock.sendMessage(m.key.remoteJid, {
                text: `❌ *Download Failed*\n\nCould not find or download *${query}* from any provider.\n_Error: ${err.message}_`,
                edit: statusMsg.key
            });
        }
    }
};