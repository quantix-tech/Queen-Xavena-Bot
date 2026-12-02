import { getPrefix } from '../../lib/config.js';

export default {
    command: 'apps',
    aliases: ['appsearch', 'searchapp'],
    description: 'Search for apps live on Aptoide / Show top apps',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'apps',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const query = args.join(' ').trim();

    

        try {
            const aptoide = await import('aptoide-scraper');

            let results = [];
            let title = '';

            // ===== CASE 1: NO QUERY -> SHOW TOP 10 =====
            if (!query) {
                title = `🔥 *Top 10 Apps on Aptoide*`;

                // Aptoide-scraper has no "list all", so we use Aptoide's own top-apps API
                try {
                    const res = await fetch('https://ws75.aptoide.com/api/7/listApps?store_name=apps&limit=10&sort=downloads&order=desc');
                    const json = await res.json();
                    // listApps returns datalist.list[]
                    const list = json?.datalist?.list || [];
                    results = list.map(app => ({
                        name: app.name,
                        id: app.package,
                        version: app.file?.vername || app.vername,
                        downloads: app.stats?.downloads
                    }));
                } catch (e) {
                    // Fallback if Aptoide API fails: search for a popular letter
                    console.error('[apps:top] API failed, fallback:', e.message);
                    results = await aptoide.search('a');
                }
            }
            // ===== CASE 2: WITH QUERY -> SEARCH =====
            else {
                title = `📱 *Search Results: ${query}*`;
                results = await aptoide.search(query);
            }

            if (!results || results.length === 0) {
           
                return ctx.reply(query
                    ? `❌ No apps found for *${query}*.`
                    : `❌ Could not load top apps. Try \`${prefix}apps whatsapp\``);
            }

            // ===== FORMAT (first 10 only) =====
            let text = `${title}\n\n`;
            results.slice(0, 10).forEach((app, i) => {
                // Handle both shapes: scraper returns {name, id} / API returns {name, package}
                const name = app.name || app.title || 'Unknown';
                const pkg = app.id || app.package || app.packageName || '';
                const version = app.version || app.vername || '';

                text += `${i + 1}. *${name}*\n`;
                if (pkg) text += `   📦 \`${pkg}\`\n`;
                if (version) text += `   🔢 v${version}\n`;
                if (app.downloads) text += `   ⬇️ ${Number(app.downloads).toLocaleString()} downloads\n`;
                text += `\n`;
            });

            text += query
                ? `_Use \`${prefix}apk <app name>\` to download._`
                : `_To search, use \`${prefix}apps <app name>\`\n_To download, use \`${prefix}apk <app name>\`_`;

            await ctx.reply(text);
    

        } catch (err) {
            console.error('[apps]', err);
         
            await ctx.reply(`❌ Failed to load apps.\n_Error: ${err.message}_`);
        }
    }
};