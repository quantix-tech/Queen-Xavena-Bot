import axios from 'axios';
import { getLinkPreview } from 'link-preview-js';

// 👇 Lazy-load sharp so it only tries to load when a preview is built
let sharp;
async function getSharp() {
    if (sharp !== undefined) return sharp;
    try {
        const mod = await import('sharp');
        sharp = mod.default || mod;
    } catch (e) {
        console.error('[linkPreview] sharp failed to load, using fallback:', e.message);
        sharp = null;
    }
    return sharp;
}

export function getChannelContext() {
    return {
        forwardingScore: 999,
        isForwarded: true,
        forwardedNewsletterMessageInfo: {
            newsletterName: "👑",
            newsletterJid: "120363406549205665@newsletter",
            serverMessageId: -1
        }
    };
}

export async function buildLinkPreview(url) {
    try {
        const preview = await getLinkPreview(url, {
            timeout: 5000,
            headers: { "user-agent": "Mozilla/5.0" }
        });

        let jpegThumbnail = null;
        let thumbnailWidth = 640;   // safe fallback
        let thumbnailHeight = 360;  // safe fallback

        if (preview.images && preview.images.length > 0) {
            try {
                const imgRes = await axios.get(preview.images[0], { responseType: 'arraybuffer' });
                const imgBuffer = Buffer.from(imgRes.data);

                const sharpLib = await getSharp();

                if (sharpLib) {
                    // ✅ Try to use sharp for accurate dimensions + optimized thumbnail
                    try {
                        const metadata = await sharpLib(imgBuffer).metadata();
                        thumbnailWidth = metadata.width || 640;
                        thumbnailHeight = metadata.height || 360;

                        jpegThumbnail = await sharpLib(imgBuffer)
                            .resize({ width: 640, withoutEnlargement: true })
                            .jpeg({ quality: 80 })
                            .toBuffer();
                    } catch (e) {
                        console.error('[linkPreview] sharp processing failed, using raw buffer:', e.message);
                        jpegThumbnail = imgBuffer;
                    }
                } else {
                    // ⚠️ sharp unavailable — send the raw image buffer
                    jpegThumbnail = imgBuffer;
                }
            } catch (e) {
                console.error('[linkPreview] Image download failed:', e.message);
            }
        }

        return {
            'canonical-url': preview.url,
            'matched-text': preview.url,
            title: preview.title || 'No Title',
            description: preview.description || 'No Description',
            jpegThumbnail: jpegThumbnail,
            thumbnailWidth: thumbnailWidth,
            thumbnailHeight: thumbnailHeight,
            highQualityThumbnail: preview.images && preview.images.length > 0
                ? { url: preview.images[0] }
                : null,
            renderLargerThumbnail: true
        };
    } catch (err) {
        console.error('Link preview error:', err.message);
        return null;
    }
}