import { getPrefix } from '../../lib/config.js';
import gplay from 'google-play-scraper';
import axios from 'axios';

// ─── PLAY STORE SCRAPING WITH DIFFERENT HEADERS ───
// Play Store dey block default axios headers, so we rotate Android headers
const HEADER_SETS = [
    {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Referer': 'https://play.google.com/',
        'Sec-Ch-Ua': '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
        'Sec-Ch-Ua-Mobile': '?1',
        'Sec-Ch-Ua-Platform': '"Android"',
    },
    {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 10; SM-G975F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.8',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Referer': 'https://play.google.com/store/search?q=whatsapp&c=apps',
    },
    {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    }
];

async function scrapePlaySize(pkg) {
    const url = `https://play.google.com/store/apps/details?id=${pkg}&hl=en_US&gl=US`;
    for (let i = 0; i < HEADER_SETS.length; i++) {
        try {
            const res = await axios.get(url, {
                headers: HEADER_SETS[i],
                timeout: 20000
            });
            const html = res.data;

            let m = html.match(/"downloadSize"\s*:\s*"([^"]+)"/i)
                || html.match(/"size"\s*:\s*"(\d+(\.\d+)?\s*(MB|GB|KB|M|B))"/i)
                || html.match(/Download size<\/div>.*?([\d.]+\s*(MB|GB|KB))/is)
                || html.match(/Size<\/div>.*?([\d.]+\s*(MB|GB|KB))/is);

            if (m) return m[1];

            const idx = html.indexOf('Download size');
            if (idx !== -1) {
                const snippet = html.slice(idx, idx + 500);
                const m2 = snippet.match(/([\d.]+\s*(MB|GB|KB))/i);
                if (m2) return m2[1];
            }
        } catch (e) {
            console.log(`[appinfo] Header set ${i + 1} failed:`, e.message, e.response?.status);
        }
    }
    return null;
}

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

            // ─── TRY 0: GOOGLE PLAY (no token needed) ───
            try {
                const search = await gplay.search({ term: query, num: 1 });
                if (search?.length > 0) {
                    const top = search[0];
                    const pkg = top.appId;
                    const detail = await gplay.app({ appId: pkg }).catch(() => top);

                    let sizeStr = detail.size || null;

                    // ─── NEW: Play Store scraping with different headers ───
                    // If gplay no give size or e say "Varies", scrape Play Store page directly
                    if (!sizeStr || String(sizeStr).toLowerCase().includes('varies')) {
                        const scraped = await scrapePlaySize(pkg);
                        if (scraped) sizeStr = scraped;
                    }

                    // If Play no give size, use Aptoide total as estimate for size only
                    if (!sizeStr) {
                        try {
                            const aRes = await fetch(`https://ws75.aptoide.com/api/7/getApp?package=${encodeURIComponent(pkg)}`);
                            const aJson = await aRes.json();
                            const aApp = aJson?.nodes?.meta?.data;
                            let t = 0;
                            if (aApp?.file?.filesize) t += aApp.file.filesize;
                            for (const s of (aApp?.file?.split || [])) t += s.filesize || 0;
                            if (aApp?.file?.obb) {
                                t += (aApp.file.obb.main?.filesize || 0) + (aApp.file.obb.patch?.filesize || 0);
                            }
                            if (t > 0) sizeStr = `~${(t / 1024 / 1024).toFixed(1)} MB`;
                        } catch {}
                    }

                    info = {
                        name: detail.title || top.title,
                        package: pkg,
                        version: detail.version || top.version,
                        size: sizeStr,
                        updated: detail.updated || detail.released,
                        developer: detail.developer,
                        icon: detail.icon || top.icon,
                        downloads: detail.installs || detail.minInstalls,
                        rating: detail.score || detail.scoreText,
                        source: 'Google Play'
                    };
                }
            } catch (e) {
                console.log('[appinfo] Play failed, falling back:', e.message);
            }

            // ─── TRY 1: APKPure lib ───
            if (!info) {
                try {
                    const pureMod = await import('@lurepos/apkpure');
                    const ApkPure = pureMod.ApkPure || pureMod.default?.ApkPure || pureMod.default;
                    if (typeof ApkPure === 'function') {
                        const client = new ApkPure({ outputDir: './downloads' });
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
            }

            // ─── TRY 2: Aptoide (full fallback) ───
            if (!info) {
                const searchRes = await fetch(`https://ws75.aptoide.com/api/7/apps/search?query=${encodeURIComponent(query)}&limit=1`);
                const searchJson = await searchRes.json();
                const found = searchJson?.datalist?.list?.[0];
                if (!found) {
                    await ctx.react('❌');
                    return ctx.reply(`❌ Could not find an app named *${query}*.`);
                }
                let app = found;
                try {
                    const detailRes = await fetch(`https://ws75.aptoide.com/api/7/getApp?package=${encodeURIComponent(found.package)}`);
                    const detailJson = await detailRes.json();
                    app = detailJson?.nodes?.meta?.data || found;
                } catch {}
                let totalSize = 0;
                if (app.file?.filesize) totalSize += app.file.filesize;
                for (const split of (app.file?.split || [])) totalSize += split.filesize || 0;
                if (app.file?.obb) {
                    totalSize += (app.file.obb.main?.filesize || 0) + (app.file.obb.patch?.filesize || 0);
                }
                if (totalSize === 0) totalSize = found.file?.filesize || 0;

                info = {
                    name: app.name,
                    package: app.package,
                    version: app.file?.vername || app.vername || found.file?.vername,
                    size: totalSize ? (totalSize / 1024 / 1024).toFixed(1) + ' MB' : null,
                    updated: app.updated,
                    store: app.store?.name,
                    developer: app.developer || null,
                    icon: app.icon,
                    downloads: app.stats?.downloads,
                    rating: app.stats?.rating?.avg,
                    source: 'Aptoide'
                };
            }

            // ─── FORMAT (fixed rating + date) ───
            const ratingText = info.rating ? Number(info.rating).toFixed(1) : null;

            let updatedText = null;
            if (info.updated) {
                const d = new Date(Number(info.updated));
                if (!isNaN(d.getTime())) {
                    updatedText = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
                } else {
                    updatedText = String(info.updated);
                }
            }

            let downloadsText = null;
            if (info.downloads) {
                const num = Number(String(info.downloads).replace(/[^0-9]/g, ''));
                downloadsText = num ? num.toLocaleString() : String(info.downloads);
            }

            let text = `📱 *App Info* (${info.source})\n\n`;
            text += `📌 *Name:* ${info.name}\n`;
            text += `📦 *Package:* ${info.package}\n`;
            if (info.version) text += `🔢 *Version:* ${info.version}\n`;
            if (info.size) text += `📁 *Size:* ${info.size}\n`;
            else text += `📁 *Size:* Varies with device\n`;
            if (downloadsText) text += `⬇️ *Downloads:* ${downloadsText}\n`;
            if (ratingText) text += `⭐ *Rating:* ${ratingText}/5\n`;
if (updatedText) text += `📅 *Updated:* ${updatedText}\n`;
if (info.developer) text += `👨‍💻 *Developer:* ${info.developer}\n`;
else if (info.store) text += `🏪 *Store:* ${info.store}\n`;
text += `\n🔗 *Link:* https://play.google.com/store/apps/details?id=${info.package}\n`;
text += `\n_Use \`${prefix}apk ${info.name}\` to download._`;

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