import { ApkPure } from '@lurepos/apkpure';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'appinfo',
    aliases: ['apkinfo'],
    description: 'Get information about an Android app',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'appinfo <app name>',

    async execute(sock, m, args, ctx) {
        const query = args.join(' ');
        if (!query) {
            return ctx.reply(`📱 *App Info*\n\nUsage: \`${getPrefix()}appinfo <app name>\``);
        }

        await ctx.react('🔍');

        try {
            const client = new ApkPure({ outputDir: './downloads' });
            
            // 1. Search for the app to get the package ID
            const searchResults = await client.searchPackages(query);
            
            if (!searchResults || searchResults.length === 0) {
                await ctx.react('❌');
                return ctx.reply(`❌ Could not find an app named *${query}*.`);
            }

            // 2. Take the top result and get its full info
            const topApp = searchResults[0];
            const info = await client.getPackageInfo(topApp.id);

            // 3. Format the response
            let text = `📱 *App Info*\n\n`;
            text += `📌 *Name:* ${info.name || topApp.name}\n`;
            text += `📦 *Package:* ${topApp.id}\n`;
            
            if (info.version) text += `🔢 *Version:* ${info.version}\n`;
            if (info.size) text += `📁 *Size:* ${info.size}\n`;
            if (info.updated) text += `📅 *Updated:* ${info.updated}\n`;
            if (info.developer) text += `👨‍💻 *Developer:* ${info.developer}\n`;
            
            // App link on APKPure
            const appLink = `https://apkpure.com/x/${topApp.id}`;
            text += `\n🔗 *Link:* ${appLink}`;
            text += `\n\n_Use \`.apk ${info.name || topApp.name}\` to download._`;

            // 4. Send with the app icon if available
            if (info.icon) {
                await sock.sendMessage(m.key.remoteJid, {
                    image: { url: info.icon },
                    caption: text
                }, { quoted: m });
            } else {
                await ctx.reply(text);
            }

            await ctx.react('✅');

        } catch (err) {
            console.error('[appinfo]', err.message);
            await ctx.react('❌');
            await ctx.reply(`❌ Failed to fetch app info: ${err.message}`);
        }
    }
};