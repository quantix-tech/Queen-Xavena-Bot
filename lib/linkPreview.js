import axios from 'axios';
import { getLinkPreview } from 'link-preview-js';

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

export async function buildLinkPreview(url, sock = null) {
    let title = 'Link Preview';
    let description = 'Tap to open link.';
    let jpegThumbnail = null;
    let previewUrl = url;

    // ─── 1. WHATSAPP GROUP LINKS ───
    if (url.includes('chat.whatsapp.com')) {
        // Hardcode a good fallback in case the API fails
        title = 'WhatsApp Group Invite';
        description = 'Tap to join the group.';
        previewUrl = url.startsWith('http') ? url : `https://${url}`;

        // Try to fetch the actual group name via Baileys
        if (sock) {
            try {
                const code = url.split('chat.whatsapp.com/')[1]?.split('?')[0];
                if (code) {
                    const groupInfo = await sock.groupGetInviteInfo(code);
                    if (groupInfo) {
                        title = groupInfo.subject || title;
                        description = groupInfo.desc || `Group chat • ${groupInfo.size || 'Many'} members`;
                    }
                }
            } catch (e) {
                console.log('[linkPreview] Could not fetch group info via Baileys:', e.message);
            }
        }

        // Return immediately so link-preview-js doesn't override with "Link Preview"
        return {
            'canonical-url': previewUrl,
            'matched-text': url,
            title: title,
            description: description,
            jpegThumbnail: null, // No image for WA links
            renderLargerThumbnail: false
        };
    }

    // ─── 2. GENERAL WEBSITE SCRAPING ───
    try {
        const preview = await getLinkPreview(url, { 
            timeout: 8000, 
            headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" } 
        });

        if (preview) {
            title = preview.title || title;
            description = preview.description || description;
            previewUrl = preview.url || url;

            if (preview.images && preview.images.length > 0) {
                try {
                    const imgRes = await axios.get(preview.images[0], { responseType: 'arraybuffer', timeout: 5000 });
                    jpegThumbnail = Buffer.from(imgRes.data);
                } catch (e) {
                    console.log('[linkPreview] Image download failed:', e.message);
                }
            }
        }
    } catch (err) {
        console.log('[linkPreview] Scraper failed:', err.message);
    }

    return {
        'canonical-url': previewUrl,
        'matched-text': url,
        title: title,
        description: description,
        jpegThumbnail: jpegThumbnail,
        thumbnailWidth: jpegThumbnail ? 640 : undefined,
        thumbnailHeight: jpegThumbnail ? 360 : undefined,
        renderLargerThumbnail: true
    };
}