import { getPrefix } from '../../lib/config.js';

export default {
    command: 'appinfo',
    aliases: ['apkinfo'],
    description: 'Get information about an Android app',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'appinfo <app name>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const query = args.join(' ').trim();
        if (!query) {
            return ctx.reply(`📱 *App Info*\n\nUsage: \`${prefix}appinfo <app name>\`\nExample: \`${prefix}appinfo whatsapp\``);
        }

        await ctx.react('🔍');

        try {
            let info = null;

            // ─── TRY 1: @lurepos/apkpure lib (if its methods actually exist) ───
            try {
                const pureMod = await import('@lurepos/apkpure');
                const ApkPure = pureMod.ApkPure || pureMod.default?.ApkPure || pureMod.default;
                if (typeof ApkPure === 'function') {
                    const client = new ApkPure({ outputDir: './downloads' });
                    console.log('[appinfo] ApkPure methods:', Object.keys(client));

                    const searchFn = client.searchPackages || client.search || client.searchApps;
                    if (searchFn) {
                        const results = await searchFn.call(client, query);
                        if (results?.length > 0) {
                            const top = results[0];
                            const pkgId = top.id || top.package;
                            let detail = top;
                            // Only call getPackageInfo if it actually exists
                            const infoFn = client.getPackageInfo || client.getAppInfo || client.getPackageDetails;
                            if (infoFn) {
                                try { detail = await infoFn.call(client, pkgId); } catch {}
                            }
                            info = {
                                name: detail.name || top.name,
                                package: pkgId,
                                version: detail.version || detail.vername || top.version,
                                size: detail.size,
                                updated: detail.updated || detail.lastUpdated,
                                developer: detail.developer || detail.author,
                                icon: detail.icon || detail.iconUrl || top.icon,
                                downloads: detail.downloads,
                                source: 'APKPure'
                            };
                        }
                    }
                }
            } catch (e) {
                console.log('[appinfo] APKPure lib failed, falling back:', e.message);
            }

            // ─── TRY 2: Aptoide official API (reliable, no lib needed) ───
            if (!info) {
                const res = await fetch(`https://ws75.aptoide.com/api/7/apps/search?query=${encodeURIComponent(query)}&limit=1`);
                const json = await res.json();
                const app = json?.datalist?.list?.[0];
                if (!app) {
                    await ctx.react('❌');
                    return ctx.reply(`❌ Could not find an app named *${query}*.`);
                }
                info = {
                    name: app.name,
                    package: app.package,
                    version: app.file?.vername,
                    size: app.file?.filesize ? (app.file.filesize / 1024 / 1024).toFixed(1) + ' MB' : null,
                    updated: app.updated,
                    developer: app.store?.name,
                    icon: app.icon,
                    downloads: app.stats?.downloads,
                    rating: app.stats?.rating?.avg,
                    source: 'Aptoide'
                };
            }

            // ─── FORMAT ───
            let text = `📱 *App Info* (${info.source})\n\n`;
            text += `📌 *Name:* ${info.name}\n`;
            text += `📦 *Package:* ${info.package}\n`;
            if (info.version) text += `🔢 *Version:* ${info.version}\n`;
            if (info.size) text += `📁 *Size:* ${info.size}\n`;
            if (info.downloads) text += `⬇️ *Downloads:* ${Number(info.downloads).toLocaleString()}\n`;
            if (info.rating) text += `⭐ *Rating:* ${info.rating}/5\n`;
            if (info.updated) text += `📅 *Updated:* ${info.updated}\n`;
            if (info.developer) text += `👨‍💻 *Developer:* ${info.developer}\n`;
            text += `\n🔗 *Link:* https://apkpure.com/${info.package}\n`;
            text += `\n_Use \`${prefix}apk ${info.name}\` to download._`;

            // ─── SEND (with icon if available) ───
            if (info.icon) {
                try {
                    await sock.sendMessage(m.key.remoteJid, {
                        image: { url: info.icon },
                        caption: text
                    }, { quoted: m });
                } catch {
                    await ctx.reply(text); // fallback if icon URL dead
                }
            } else {
                await ctx.reply(text);
            }

            await ctx.react('✅');

        } catch (err) {
            console.error('[appinfo]', err);
            await ctx.react('❌');
            await ctx.reply(`❌ Failed to fetch app info: ${err.message}`);
        }
    }
};