import axios from 'axios';
import fs from 'fs';
import os from 'os';

async function fetchBuffer(url) {
    const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 90000,
        headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 10)' }
    });
    return Buffer.from(res.data);
}

export async function searchAndDownload(appName, onProgress) {
    const searchName = appName.trim();
    const errors = [];

    // ─── TRY 1: Aptoide Direct API ───
    try {
        if (onProgress) await onProgress('Aptoide');
        console.log(`[APK DEBUG] Trying Aptoide search for: ${searchName}`);

        const sr = await axios.get(`https://ws75.aptoide.com/api/7/apps/search?query=${encodeURIComponent(searchName)}&limit=5`, { timeout: 20000 });
        console.log(`[APK DEBUG] Aptoide search status: ${sr.status}, total: ${sr.data?.datalist?.total}`);

        const list = sr.data?.datalist?.list || [];
        if (list.length === 0) throw new Error('Aptoide search returned 0 results');

        console.log(`[APK DEBUG] Aptoide found:`, list.map(x => `${x.name} - ${x.package}`));

        const top = list[0];
        const pkg = top.package;

        const detail = await axios.get(`https://ws75.aptoide.com/api/7/getApp?package=${encodeURIComponent(pkg)}`, { timeout: 20000 });
        const app = detail.data?.nodes?.meta?.data;
        const dl = app?.file?.path;
        console.log(`[APK DEBUG] Aptoide dllink:`, dl ? dl.slice(0, 100) + '...' : 'NULL', 'filesize:', app?.file?.filesize);

        if (!dl) throw new Error('Aptoide getApp returned no download link');

        const buffer = await fetchBuffer(dl);
        console.log(`[APK DEBUG] Downloaded buffer: ${buffer.length} bytes`);
        if (buffer.length < 100 * 1024) throw new Error(`File too small: ${buffer.length} bytes`);

        return {
            provider: 'Aptoide',
            name: app.name || top.name,
            package: pkg,
            buffer,
            size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB'
        };
    } catch (e) {
        console.log('[APK DEBUG] Aptoide direct FAILED:', e.message);
        errors.push(`Aptoide: ${e.message}`);
    }

    // ─── TRY 2: APKPure lib ───
    try {
        if (onProgress) await onProgress('APKPure');
        console.log(`[APK DEBUG] Trying APKPure lib for: ${searchName}`);
        const { ApkPure } = await import('@lurepos/apkpure');
        const client = new ApkPure({ outputDir: os.tmpdir() });
        const sr = await client.searchPackages(searchName);
        console.log(`[APK DEBUG] APKPure search found:`, sr?.length, sr?.[0]?.id);
        if (!sr?.length) throw new Error('APKPure search 0 results');

        const result = await client.downloadPackage(sr[0].id, { limit: 1, outputDir: os.tmpdir() });
        console.log(`[APK DEBUG] APKPure download result:`, result);
        const fp = result?.filePath || result?.path;
        if (!fp || !fs.existsSync(fp)) throw new Error('APKPure no filePath');
        const buffer = fs.readFileSync(fp);
        try { fs.unlinkSync(fp); } catch {}
        return {
            provider: 'APKPure',
            name: sr[0].name,
            package: sr[0].id,
            buffer,
            size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB'
        };
    } catch (e) {
        console.log('[APK DEBUG] APKPure FAILED:', e.message);
        errors.push(`APKPure: ${e.message}`);
    }

    // ─── TRY 3: Aptoide Scraper (last resort) ───
    try {
        if (onProgress) await onProgress('Aptoide Backup');
        console.log(`[APK DEBUG] Trying aptoide-scraper for: ${searchName}`);
        const aptoide = await import('aptoide-scraper');
        const results = await aptoide.search(searchName);
        console.log(`[APK DEBUG] aptoide-scraper found:`, results?.length);
        if (!results?.length) throw new Error('aptoide-scraper 0 results');
        const top = results[0];
        const dl = await aptoide.download(top.id || top.package);
        console.log(`[APK DEBUG] aptoide-scraper dllink:`, dl?.dllink ? 'YES' : 'NO');
        if (!dl?.dllink) throw new Error('aptoide-scraper no dllink');
        const buffer = await fetchBuffer(dl.dllink);
        return {
            provider: 'Aptoide',
            name: dl.name || top.name,
            package: top.id,
            buffer,
            size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB'
        };
    } catch (e) {
        console.log('[APK DEBUG] aptoide-scraper FAILED:', e.message);
        errors.push(`Scraper: ${e.message}`);
    }

    throw new Error(errors.join(' | '));
}