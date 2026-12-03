import axios from 'axios';

const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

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

    // ─── TRY 1: Aptoide via POST (fixes 400) ───
    try {
        if (onProgress) await onProgress('Aptoide');
        console.log(`[APK] Aptoide POST search: ${searchName}`);

        const sr = await axios.post(`https://ws75.aptoide.com/api/7/listSearchApps`,
            { query: searchName, limit: 5 },
            { headers: { 'User-Agent': UA, 'Content-Type': 'application/json' }, timeout: 20000 }
        );

        const list = sr.data?.datalist?.list || [];
        console.log(`[APK] Aptoide found:`, list.map(x => `${x.name} - ${x.package}`));
        if (list.length === 0) throw new Error('Aptoide 0 results');

        const lower = searchName.toLowerCase();
        const top = list.find(x => x.name?.toLowerCase() === lower) || list[0];
        const pkg = top.package;

        const detail = await axios.post(`https://ws75.aptoide.com/api/7/getApp`,
            { package: pkg },
            { headers: { 'User-Agent': UA, 'Content-Type': 'application/json' }, timeout: 20000 }
        );

        const app = detail.data?.nodes?.meta?.data;
        const dl = app?.file?.path;
        console.log(`[APK] Aptoide dllink:`, dl ? 'YES' : 'NULL');
        if (!dl) throw new Error('Aptoide no dllink');

        const buffer = await fetchBuffer(dl);
        if (buffer.length < 100 * 1024) throw new Error('File too small');
        return { provider: 'Aptoide', name: app.name || top.name, package: pkg, buffer, size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB' };
    } catch (e) {
        console.log('[APK] Aptoide POST FAILED:', e.message, e.response?.status);
        errors.push(`Aptoide: ${e.message} (${e.response?.status || ''})`);
    }

    // ─── TRY 2: APKCombo (no Cloudflare block) ───
    try {
        if (onProgress) await onProgress('APKCombo');
        console.log(`[APK] APKCombo search: ${searchName}`);

        const searchPage = await axios.get(`https://apkcombo.com/search`, {
            params: { q: searchName },
            headers: { 'User-Agent': UA },
            timeout: 20000
        });
        const html = searchPage.data;
        // e.g. /whatsapp-messenger/com.whatsapp/
        const m = html.match(/href="\/([a-z0-9\-]+)\/([a-zA-Z0-9._]+)\/"/i);
        console.log(`[APK] APKCombo match:`, m ? m[0] : 'NULL');
        if (!m) throw new Error('APKCombo no result');

        const slug = m[1], pkg = m[2];
        const dlPage = await axios.get(`https://apkcombo.com/${slug}/${pkg}/download/apk`, {
            headers: { 'User-Agent': UA }, timeout: 20000
        });
        const dlHtml = dlPage.data;
        // APKCombo direct link is in <a class="download-btn" href="...">
        const dlMatch = dlHtml.match(/href="(https:\/\/[^"]*\.apk[^"]*)"/i) || dlHtml.match(/https:\/\/dl\.apkcombo\.com[^"' ]+/i);
        console.log(`[APK] APKCombo dllink:`, dlMatch ? dlMatch[1]?.slice(0, 80) || dlMatch[0].slice(0, 80) : 'NULL');
        if (!dlMatch) throw new Error('APKCombo no dllink');

        const buffer = await fetchBuffer(dlMatch[1] || dlMatch[0]);
        if (buffer.length < 100 * 1024) throw new Error('File too small');
        return { provider: 'APKCombo', name: searchName, package: pkg, buffer, size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB' };
    } catch (e) {
        console.log('[APK] APKCombo FAILED:', e.message, e.response?.status);
        errors.push(`APKCombo: ${e.message}`);
    }

    // ─── TRY 3: Uptodown (most stable) ───
    try {
        if (onProgress) await onProgress('Uptodown');
        console.log(`[APK] Uptodown search: ${searchName}`);

        const searchPage = await axios.get(`https://en.uptodown.com/android/search/${encodeURIComponent(searchName)}`, {
            headers: { 'User-Agent': UA }, timeout: 20000
        });
        const html = searchPage.data;
        // e.g. https://whatsapp-messenger.en.uptodown.com/android
        const m = html.match(/https:\/\/([a-z0-9\-]+)\.en\.uptodown\.com\/android/i);
        console.log(`[APK] Uptodown match:`, m ? m[0] : 'NULL');
        if (!m) throw new Error('Uptodown no result');

        const appUrl = m[0];
        const appPage = await axios.get(appUrl, { headers: { 'User-Agent': UA }, timeout: 20000 });
        const appHtml = appPage.data;
        // Uptodown download button: /android/download/<id>
        const dlMatch = appHtml.match(/https:\/\/dw\.uptodown\.com\/dwn\/[^"' ]+/i) || appHtml.match(/\/android\/download\/\d+/i);
        console.log(`[APK] Uptodown dllink:`, dlMatch ? dlMatch[0].slice(0, 80) : 'NULL');
        if (!dlMatch) throw new Error('Uptodown no dllink');

        let dlUrl = dlMatch[0];
        if (dlUrl.startsWith('/')) dlUrl = 'https://en.uptodown.com' + dlUrl;

        const buffer = await fetchBuffer(dlUrl);
        if (buffer.length < 100 * 1024) throw new Error('File too small');
        // Uptodown package we don't know exactly, use slug
        return { provider: 'Uptodown', name: searchName, package: m[1], buffer, size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB' };
    } catch (e) {
        console.log('[APK] Uptodown FAILED:', e.message, e.response?.status);
        errors.push(`Uptodown: ${e.message}`);
    }

    throw new Error(errors.join(' | '));
}