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
                // 1. Search to get package
                const searchRes = await fetch(`https://ws75.aptoide.com/api/7/apps/search?query=${encodeURIComponent(query)}&limit=1`);
                const searchJson = await searchRes.json();
                const found = searchJson?.datalist?.list?.[0];
                if (!found) {
                    await ctx.react('❌');
                    return ctx.reply(`❌ Could not find an app named *${query}*.`);
                }

                // 2. Get FULL details - this has all splits + OBB, not just first file
                let app = found;
                try {
                    const detailRes = await fetch(`https://ws75.aptoide.com/api/7/getApp?package=${encodeURIComponent(found.package)}`);
                    const detailJson = await detailRes.json();
                    app = detailJson?.nodes?.meta?.data || found;
                } catch {}

                // 3. Calculate TOTAL size: sum all splits + OBB
                // Search API only gives first file (e.g. 3.2MB), real size is sum of all
                let totalSize = 0;
                if (app.file?.filesize) totalSize += app.file.filesize;
                const splits = app.file?.split || [];
                for (const split of splits) totalSize += split.filesize || 0;
                if (app.file?.obb) {
                    totalSize += (app.file.obb.main?.filesize || 0) + (app.file.obb.patch?.filesize || 0);
                }
                if (totalSize === 0) totalSize = found.file?.filesize || 0;

                info = {
                    name: app.name,
                    package: app.package,
                    // Use vername (5.09) not vercode (998)
                    version: app.file?.vername || app.vername || found.file?.vername,
                    size: totalSize ? (totalSize / 1024 / 1024).toFixed(1) + ' MB' : null,
                    updated: app.updated,
                    // Don't call store name "Developer" - it's just the uploader
                    store: app.store?.name,
                    developer: app.developer || null,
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
            if (info.size) text += `📁 *Size:* ~${info.size} (total download)\n`;
            if (info.downloads) text += `⬇️ *Downloads:* ${Number(info.downloads).toLocaleString()}\n`;
            if (info.rating) text += `⭐ *Rating:* ${info.rating}/5\n`;
            if (info.updated) text += `📅 *Updated:* ${info.updated}\n`;
            if (info.developer) text += `👨‍💻 *Developer:* ${info.developer}\n`;
            else if (info.store) text += `🏪 *Store:* ${info.store}\n`;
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
                    await ctx.reply(text);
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