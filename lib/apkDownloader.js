import axios from 'axios';

const UA = 'Mozilla/5.0 (Linux; Android 10; Pixel 4) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';

async function fetchBuffer(url) {
    const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 120000,
        headers: { 'User-Agent': UA },
        maxRedirects: 5
    });
    return Buffer.from(res.data);
}

export async function searchAndDownload(appName, onProgress) {
    const searchName = appName.trim();
    const errors = [];

    // ─── TRY 1: Aptoide - CORRECT ENDPOINT listSearchApps ───
    try {
        if (onProgress) await onProgress('Aptoide');
        console.log(`[APK] Aptoide listSearchApps for: ${searchName}`);

        const sr = await axios.get(`https://ws75.aptoide.com/api/7/listSearchApps`, {
            params: { query: searchName, limit: 5 },
            headers: { 'User-Agent': UA },
            timeout: 20000
        });

        const list = sr.data?.datalist?.list || [];
        console.log(`[APK] Aptoide found:`, list.map(x => `${x.name} - ${x.package}`));
        if (list.length === 0) throw new Error('Aptoide found 0 results');

        // Prefer exact name match
        const lower = searchName.toLowerCase();
        const top = list.find(x => x.name?.toLowerCase() === lower) || list[0];
        const pkg = top.package;

        const detail = await axios.get(`https://ws75.aptoide.com/api/7/getApp`, {
            params: { package: pkg },
            headers: { 'User-Agent': UA },
            timeout: 20000
        });

        const app = detail.data?.nodes?.meta?.data;
        const dl = app?.file?.path;
        console.log(`[APK] Aptoide dllink:`, dl ? 'YES' : 'NULL', 'size:', app?.file?.filesize);
        if (!dl) throw new Error('Aptoide getApp no download link');

        const buffer = await fetchBuffer(dl);
        console.log(`[APK] Aptoide buffer: ${buffer.length}`);
        if (buffer.length < 100 * 1024) throw new Error(`File too small: ${buffer.length}`);

        return {
            provider: 'Aptoide',
            name: app.name || top.name,
            package: pkg,
            buffer,
            size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB'
        };
    } catch (e) {
        console.log('[APK] Aptoide FAILED:', e.message, e.response?.status, e.response?.data?.errors);
        errors.push(`Aptoide: ${e.message}`);
    }

    // ─── TRY 2: APKPure - DIRECT SCRAPE, NO LIB ───
    try {
        if (onProgress) await onProgress('APKPure');
        console.log(`[APK] APKPure scrape for: ${searchName}`);

        // Search page
        const searchPage = await axios.get(`https://apkpure.com/search`, {
            params: { q: searchName },
            headers: { 'User-Agent': UA },
            timeout: 20000
        });

        const html = searchPage.data;
        // Find first /<slug>/<package> link
        // Example: /killer-bean-unleashed/com.KillerBeanStudios.KillerBeanUnleashed
        const matches = [...html.matchAll(/href="\/([a-z0-9\-]+)\/([a-zA-Z0-9._]+)"/gi)];
        console.log(`[APK] APKPure matches:`, matches.slice(0, 3).map(m => m[0]));
        if (matches.length === 0) throw new Error('APKPure search no results');

        // Filter out non-app links (like /search, /category etc)
        const valid = matches.find(m => m[2].includes('.') && !m[1].includes('search'));
        if (!valid) throw new Error('APKPure no valid package');

        const slug = valid[1];
        const pkg = valid[2];
        console.log(`[APK] APKPure chosen: ${slug} - ${pkg}`);

        // Download page -> extract direct d.apkpure.com link
        const dlPage = await axios.get(`https://apkpure.com/${slug}/${pkg}/download`, {
            headers: { 'User-Agent': UA },
            timeout: 20000
        });
        const dlHtml = dlPage.data;
        const dlMatch = dlHtml.match(/https:\/\/d\.apkpure\.com\/b\/APK\/[^"' ]+/);
        console.log(`[APK] APKPure direct link:`, dlMatch ? dlMatch[0].slice(0, 80) : 'NULL');
        if (!dlMatch) throw new Error('APKPure no direct link');

        const buffer = await fetchBuffer(dlMatch[0]);
        console.log(`[APK] APKPure buffer: ${buffer.length}`);
        if (buffer.length < 100 * 1024) throw new Error(`File too small: ${buffer.length}`);

        return {
            provider: 'APKPure',
            name: searchName,
            package: pkg,
            buffer,
            size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB'
        };
    } catch (e) {
        console.log('[APK] APKPure FAILED:', e.message);
        errors.push(`APKPure: ${e.message}`);
    }

    throw new Error(errors.join(' | '));
}