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
            // ─── STEP 1: Find package name via Aptoide search (fast + reliable) ───
            const searchRes = await fetch(`https://ws75.aptoide.com/api/7/apps/search?query=${encodeURIComponent(query)}&limit=1`);
            const searchJson = await searchRes.json();
            const found = searchJson?.datalist?.list?.[0];
            if (!found) {
                await ctx.react('❌');
                return ctx.reply(`❌ Could not find an app named *${query}*.`);
            }
            const pkg = found.package;

            // ─── STEP 2: Get TRUE info from APKPure official API ───
            let pure = null;
            try {
                const pureRes = await fetch(`https://tapi.pureapk.com/v3/get_app_his_version?package_name=${encodeURIComponent(pkg)}&hl=en`, {
                    headers: { 'User-Agent': 'Mozilla/5.0' }
                });
                const pureJson = await pureRes.json();
                // version_list[0] = latest version, asset.size = FULL size
                pure = pureJson?.version_list?.[0] || null;
                console.log('[appinfo] APKPure raw:', JSON.stringify(pure)?.slice(0, 500));
            } catch (e) {
                console.log('[appinfo] APKPure API failed:', e.message);
            }

            // ─── STEP 3: Merge - APKPure wins for size/version/developer ───
            const asset = pure?.asset || {};
            const info = {
                name: pure?.app_name || found.name,
                package: pkg,
                // APKPure gives real version name like 5.09, not vercode 998
                version: pure?.version_name || pure?.version || found.file?.vername,
                // APKPure asset.size = FULL download size (~94MB), not split (3.2MB)
                size: asset.size ? (asset.size / 1024 / 1024).toFixed(1) + ' MB' : null,
                updated: pure?.release_date || found.updated,
                developer: pure?.developer || pure?.author || null,
                icon: found.icon || pure?.icon,
                downloads: found.stats?.downloads,
                rating: found.stats?.rating?.avg,
                source: pure ? 'APKPure' : 'Aptoide'
            };

            // If APKPure gave no size, DON'T lie - hide the line instead of showing 3.2MB
            if (!info.size && found.file?.filesize) {
                // Aptoide filesize is unreliable for split apps, so mark it clearly
                info.size = null;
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
            else if (found.store?.name) text += `🏪 *Store:* ${found.store.name}\n`;
            text += `\n🔗 *Link:* https://apkpure.com/${info.package}\n`;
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