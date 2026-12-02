import { ApkPure } from '@lurepos/apkpure';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'apps',
    aliases: ['appsearch'],
    description: 'Search for Android apps on APKPure',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'apps <app name>',

    async execute(sock, m, args, ctx) {
        const query = args.join(' ');
        if (!query) return ctx.reply(`📱 *App Search*\n\nUsage: \`${getPrefix()}apps <app name>\``);

        await ctx.react('🔍');
        try {
            const client = new ApkPure();
            const results = await client.searchPackages(query);
            
            if (!results || results.length === 0) {
                return ctx.reply('❌ No apps found.');
            }

            let text = `📱 *Search Results: ${query}*\n\n`;
            results.slice(0, 10).forEach((app, i) => {
                text += `${i + 1}. *${app.name}*\n   📦 \`${app.id}\`\n\n`;
            });
            text += `_Use \`.apk <name>\` to download._`;

            await ctx.reply(text);
            await ctx.react('✅');
        } catch (e) {
            await ctx.reply(`❌ Search failed: ${e.message}`);
        }
    }
};