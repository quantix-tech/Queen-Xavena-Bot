import { ApkPure } from '@lurepos/apkpure';
import axios from 'axios';
import fs from 'fs';
import os from 'os';
import gplay from 'google-play-scraper';

async function fetchBuffer(url) {
    const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 90000, headers: { 'User-Agent': 'Mozilla/5.0' } });
    return Buffer.from(res.data);
}

async function getRealPackage(appName) {
    try {
        const results = await gplay.search({ term: appName, num: 5 });
        if (!results?.length) return null;
        const lower = appName.toLowerCase().trim();
        const exact = results.find(r => r.title.toLowerCase() === lower);
        const chosen = exact || results[0];
        return { package: chosen.appId, name: chosen.title };
    } catch (e) {
        console.log('[APK] Play search failed:', e.message);
        return null;
    }
}

export async function searchAndDownload(appName, onProgress) {
    const tmpDir = os.tmpdir();
    const searchName = appName.trim();

    const playInfo = await getRealPackage(searchName);
    const realPackage = playInfo?.package || null;
    console.log(`[APK] Search: ${searchName} -> Play package: ${realPackage}`);

    // ─── PROVIDER 1: APKPure via LIB ───
    try {
        if (onProgress) await onProgress('APKPure');
        const client = new ApkPure({ outputDir: tmpDir });

        let targetId = realPackage;
        let targetName = playInfo?.name || searchName;

        if (!targetId) {
            const sr = await client.searchPackages(searchName);
            console.log('[APK] APKPure search:', sr?.map(x => x.id));
            if (sr?.length > 0) {
                targetId = sr[0].id || sr[0].package;
                targetName = sr[0].name;
            }
        }

        if (targetId) {
            console.log(`[APK] APKPure trying downloadPackage: ${targetId}`);
            const result = await client.downloadPackage(targetId, { limit: 1, outputDir: tmpDir });
            console.log('[APK] APKPure result:', result);
            const filePath = result?.filePath || result?.path;
            if (filePath && fs.existsSync(filePath)) {
                const buffer = fs.readFileSync(filePath);
                try { fs.unlinkSync(filePath); } catch {}
                if (buffer.length > 200 * 1024) {
                    return { provider: 'APKPure', name: targetName, package: targetId, buffer, size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB' };
                }
            }
        }
    } catch (err) {
        console.log('[APK] APKPure lib failed:', err.message);
    }

    // ─── PROVIDER 2: APKPure DIRECT LINK (no lib) ───
    // APKPure direct: https://d.apkpure.com/b/APK/<package>?version=latest
    if (realPackage) {
        try {
            if (onProgress) await onProgress('APKPure Direct');
            console.log(`[APK] Trying APKPure direct for ${realPackage}`);
            // Get download page to extract real link
            const page = await axios.get(`https://apkpure.com/${searchName.replace(/ /g, '-')}/${realPackage}/download`, {
                headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 20000
            }).catch(() => null);

            // Fallback: try d.apkpure.com directly
            const directUrl = `https://d.apkpure.com/b/APK/${realPackage}?version=latest`;
            const buffer = await fetchBuffer(directUrl);
            if (buffer.length > 200 * 1024) {
                return { provider: 'APKPure', name: playInfo?.name || searchName, package: realPackage, buffer, size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB' };
            }
        } catch (err) {
            console.log('[APK] APKPure direct failed:', err.message);
        }
    }

    // ─── PROVIDER 3: Aptoide DIRECT API (not scraper - more stable) ───
    try {
        if (onProgress) await onProgress('Aptoide');
        // If we know real package, get that exact package. Else search by name.
        let pkgToGet = realPackage;
        let displayName = playInfo?.name || searchName;

        if (!pkgToGet) {
            const sr = await axios.get(`https://ws75.aptoide.com/api/7/apps/search?query=${encodeURIComponent(searchName)}&limit=1`, { timeout: 20000 });
            pkgToGet = sr.data?.datalist?.list?.[0]?.package;
            displayName = sr.data?.datalist?.list?.[0]?.name || displayName;
        }

        if (pkgToGet) {
            console.log(`[APK] Aptoide getApp: ${pkgToGet}`);
            const detail = await axios.get(`https://ws75.aptoide.com/api/7/getApp?package=${encodeURIComponent(pkgToGet)}`, { timeout: 20000 });
            const app = detail.data?.nodes?.meta?.data;
            const dl = app?.file?.path;
            console.log('[APK] Aptoide dllink exists?', !!dl, 'size:', app?.file?.filesize);

            if (dl) {
                const buffer = await fetchBuffer(dl);
                if (buffer.length > 200 * 1024) {
                    return { provider: 'Aptoide', name: app.name || displayName, package: pkgToGet, buffer, size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB' };
                }
            }
        }
    } catch (err) {
        console.log('[APK] Aptoide API failed:', err.message);
    }

    // ─── PROVIDER 4: Aptoide SCRAPER (last resort, verified if possible) ───
    try {
        if (onProgress) await onProgress('Aptoide Backup');
        const aptoide = await import('aptoide-scraper');
        const results = await aptoide.search(searchName);
        if (results?.length > 0) {
            let top = results[0];
            if (realPackage) {
                const match = results.find(a => (a.id || a.package) === realPackage);
                if (match) top = match;
                // If no match, still use top as last resort - better than failing for WhatsApp
                else console.log(`[APK] Aptoide scraper: no exact package match, using ${top.id} as last resort`);
            }
            const dl = await aptoide.download(top.id || top.package);
            if (dl?.dllink) {
                const buffer = await fetchBuffer(dl.dllink);
                return { provider: 'Aptoide', name: dl.name || top.name, package: top.id, buffer, size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB' };
            }
        }
    } catch (err) {
        console.log('[APK] Aptoide scraper failed:', err.message);
    }

    throw new Error('Could not find verified app from any provider.');
}