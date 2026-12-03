import axios from 'axios';
import gplay from 'google-play-scraper';

const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';

async function fetchBuffer(url, headers = {}) {
    const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 120000,
        headers: { 'User-Agent': UA, ...headers },
        maxRedirects: 5,
        validateStatus: s => s < 400
    });
    return Buffer.from(res.data);
}

// Play -> real package. This is the key, no scraping.
async function resolvePackage(name) {
    // If user already gave package like com.whatsapp, use it directly
    if (/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/i.test(name.trim())) return { package: name.trim(), name: name.trim() };
    try {
        const results = await gplay.search({ term: name, num: 5 });
        console.log(`[APK] Play results:`, results?.map(r => `${r.title} - ${r.appId}`));
        if (!results?.length) return null;
        const lower = name.toLowerCase().trim();
        const exact = results.find(r => r.title.toLowerCase() === lower);
        const chosen = exact || results[0];
        return { package: chosen.appId, name: chosen.title };
    } catch (e) {
        console.log('[APK] Play failed:', e.message);
        return null;
    }
}

export async function searchAndDownload(appName, onProgress) {
    const searchName = appName.trim();
    const errors = [];

    const resolved = await resolvePackage(searchName);
    if (!resolved) throw new Error('Play could not resolve app name. Try using package name: !apk com.whatsapp');
    const pkg = resolved.package;
    const displayName = resolved.name;
    console.log(`[APK] Resolved: ${searchName} -> ${pkg}`);

    // ─── TRY 1: APKPure DIRECT by package (no search page, no Cloudflare search) ───
    try {
        if (onProgress) await onProgress('APKPure');
        const url = `https://d.apkpure.com/b/APK/${pkg}?version=latest`;
        console.log(`[APK] APKPure direct: ${url}`);
        const buffer = await fetchBuffer(url);
        console.log(`[APK] APKPure buffer: ${buffer.length}`);
        // If it returns HTML (error page) it will be small / start with <html
        if (buffer.length < 500 * 1024) throw new Error(`APKPure file too small (${buffer.length} bytes) - probably HTML error`);
        if (buffer.slice(0, 5).toString().includes('<htm')) throw new Error('APKPure returned HTML not APK');
        return { provider: 'APKPure', name: displayName, package: pkg, buffer, size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB' };
    } catch (e) {
        console.log('[APK] APKPure direct FAILED:', e.message, e.response?.status);
        errors.push(`APKPure: ${e.message}`);
    }

    // ─── TRY 2: Aptoide OLD API v3 (this one still works, ws75 is dead) ───
    try {
        if (onProgress) await onProgress('Aptoide');
        // v3 search - no auth needed
        const sr = await axios.get(`https://webservices.aptoide.com/webservices/3/apps/search`, {
            params: { query: pkg, limit: 1 },
            headers: { 'User-Agent': UA },
            timeout: 20000
        });
        const list = sr.data?.datalist?.list || [];
        console.log(`[APK] Aptoide v3 found:`, list.length);
        if (list.length === 0) throw new Error('Aptoide v3 0 results');

        // getApp v3
        const detail = await axios.get(`https://webservices.aptoide.com/webservices/3/getApp`, {
            params: { package: pkg },
            headers: { 'User-Agent': UA },
            timeout: 20000
        });
        const app = detail.data?.nodes?.meta?.data;
        const dl = app?.file?.path;
        console.log(`[APK] Aptoide v3 dllink:`, dl ? 'YES' : 'NULL');
        if (!dl) throw new Error('Aptoide v3 no dllink');
        const buffer = await fetchBuffer(dl);
        if (buffer.length < 500 * 1024) throw new Error('File too small');
        return { provider: 'Aptoide', name: app.name || displayName, package: pkg, buffer, size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB' };
    } catch (e) {
        console.log('[APK] Aptoide v3 FAILED:', e.message, e.response?.status);
        errors.push(`Aptoide: ${e.message}`);
    }

    // ─── TRY 3: APKCombo Downloader by package (POST, no scrape) ───
    try {
        if (onProgress) await onProgress('APKCombo');
        // APKCombo downloader API: POST https://apkcombo.com/downloader
        const form = new URLSearchParams();
        form.append('package', pkg);
        form.append('device', 'phone');
        form.append('arch', 'arm64-v8a');
        form.append('android', '13');
        form.append('dpi', '480');

        const gen = await axios.post(`https://apkcombo.com/downloader`, form, {
            headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', 'Referer': 'https://apkcombo.com/downloader' },
            timeout: 30000
        });
        const html = typeof gen.data === 'string' ? gen.data : JSON.stringify(gen.data);
        const dlMatch = html.match(/https:\/\/[^"' ]*\.apk[^"' ]*/i) || html.match(/https:\/\/dl\.apkcombo\.com[^"' ]+/i);
        console.log(`[APK] APKCombo dllink:`, dlMatch ? dlMatch[0].slice(0, 80) : 'NULL');
        if (!dlMatch) throw new Error('APKCombo no dllink');
        const buffer = await fetchBuffer(dlMatch[0]);
        if (buffer.length < 500 * 1024) throw new Error('File too small');
        return { provider: 'APKCombo', name: displayName, package: pkg, buffer, size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB' };
    } catch (e) {
        console.log('[APK] APKCombo FAILED:', e.message);
        errors.push(`APKCombo: ${e.message}`);
    }

    throw new Error(errors.join(' | '));
}