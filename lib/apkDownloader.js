import { ApkPure } from '@lurepos/apkpure';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import os from 'os';
import gplay from 'google-play-scraper';

async function fetchBuffer(url) {
    const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 90000, headers: { 'User-Agent': 'Mozilla/5.0' } });
    return Buffer.from(res.data);
}

// Get REAL package from Play - this is the source of truth
async function getRealPackage(appName) {
    try {
        const results = await gplay.search({ term: appName, num: 5 });
        if (!results?.length) return null;
        // Prefer exact name match, else top result
        const lower = appName.toLowerCase().trim();
        const exact = results.find(r => r.title.toLowerCase() === lower);
        const chosen = exact || results[0];
        return { package: chosen.appId, name: chosen.title };
    } catch { return null; }
}

export async function searchAndDownload(appName, onProgress) {
    const tmpDir = os.tmpdir();
    const searchName = appName.trim();

    // 1. Resolve correct package from Play FIRST
    const playInfo = await getRealPackage(searchName);
    const realPackage = playInfo?.package || null;
    console.log(`[APK] Play resolved: ${searchName} -> ${realPackage} (${playInfo?.name})`);

    // ─── PROVIDER 1: APKPure (VERIFIED) ───
    try {
        if (onProgress) await onProgress('APKPure');
        const client = new ApkPure({ outputDir: tmpDir });

        // Try download by REAL package directly - no search guess
        let targetId = realPackage;
        let targetName = playInfo?.name || searchName;

        // If Play failed, fall back to APKPure search but verify
        if (!targetId) {
            const searchResults = await client.searchPackages(searchName);
            if (searchResults?.length > 0) {
                // Prefer exact name match
                const exact = searchResults.find(a => a.name?.toLowerCase() === searchName.toLowerCase());
                const top = exact || searchResults[0];
                targetId = top.id || top.package;
                targetName = top.name;
            }
        }

        if (targetId) {
            console.log(`[APK] APKPure downloading verified package: ${targetId}`);
            const result = await client.downloadPackage(targetId, { limit: 1, outputDir: tmpDir });
            const filePath = result.filePath || result.path;
            if (filePath && fs.existsSync(filePath)) {
                const buffer = fs.readFileSync(filePath);
                try { fs.unlinkSync(filePath); } catch {}
                // Safety: reject tiny fake files (e.g 3MB for a 91MB game)
                if (buffer.length < 500 * 1024) throw new Error('APKPure file too small, likely fake');

                return {
                    provider: 'APKPure',
                    name: targetName,
                    package: targetId,
                    buffer,
                    size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB'
                };
            }
        }
    } catch (err) {
        console.log('[APK] APKPure failed:', err.message);
    }

    // ─── PROVIDER 2: Aptoide (VERIFIED - last resort) ───
    try {
        if (onProgress) await onProgress('Aptoide');
        const aptoide = await import('aptoide-scraper');
        const searchResults = await aptoide.search(searchName);

        if (searchResults?.length > 0) {
            // CRITICAL: If we know real package, ONLY accept that package
            let topApp = null;
            if (realPackage) {
                topApp = searchResults.find(a => (a.id || a.package) === realPackage);
                if (!topApp) {
                    console.log(`[APK] Aptoide rejected - package mismatch. Wanted ${realPackage}, got ${searchResults[0].id}`);
                    throw new Error(`Aptoide has no verified version for ${realPackage}`);
                }
            } else {
                topApp = searchResults[0];
            }

            const pkgId = topApp.id || topApp.package;
            const dlData = await aptoide.download(pkgId);
            if (dlData?.dllink) {
                const buffer = await fetchBuffer(dlData.dllink);
                return {
                    provider: 'Aptoide',
                    name: dlData.name || topApp.name,
                    package: pkgId,
                    buffer,
                    size: (buffer.length / 1024 / 1024).toFixed(2) + ' MB',
                    icon: dlData.icon
                };
            }
        }
    } catch (err) {
        console.log('[APK] Aptoide failed:', err.message);
    }

    throw new Error('Could not find verified app from any provider.');
}