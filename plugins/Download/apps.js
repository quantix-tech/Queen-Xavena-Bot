import { getPrefix } from '../../lib/config.js';

export default {
    command: 'apps',
    aliases: ['appsearch', 'searchapp'],
    description: 'Search for apps live on Aptoide',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'apps <app name>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const query = args.join(' ').trim();

        // If no query is provided, show the help message
        if (!query) {
            return ctx.reply(`📱 *App Search*\n\nUsage: \`${prefix}apps <app name>\`\nExample: \`${prefix}apps whatsapp\`\n\n_To download, use_ \`${prefix}apk <app name>\``);
        }

        await ctx.react('🔍');

        try {
            // 1. Fetch live results from Aptoide
            const aptoide = await import('aptoide-scraper');
            const results = await aptoide.search(query);

            if (!results || results.length === 0) {
                await ctx.react('❌');
                return ctx.reply(`❌ No apps found for *${query}*.`);
            }

            // 2. Format the results
            let text = `📱 *Search Results: ${query}*\n\n`;
            // Limit to top 10 results to keep the message clean
            results.slice(0, 10).forEach((app, i) => {
                text += `${i + 1}. *${app.name}*\n`;
                text += `   📦 \`${app.id}\`\n`;
                if (app.version) text += `   🔢 v${app.version}\n`;
                text += `\n`;
            });
            
            text += `_Use \`${prefix}apk <app name>\` to download._`;

            // 3. Send the text
            await ctx.reply(text);
            await ctx.react('✅');

        } catch (err) {
            console.error('[apps]', err.message);
            await ctx.react('❌');
            await ctx.reply(`❌ Failed to search apps.\n_Error: ${err.message}_`);
        }
    }
};