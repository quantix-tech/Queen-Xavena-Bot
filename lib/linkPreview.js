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

    // ─── 1. SPECIAL HANDLING FOR WHATSAPP GROUP LINKS ───
    // If it's a group link, we don't need a scraper. We can ask WhatsApp directly!
    if (url.includes('chat.whatsapp.com') && sock) {
        try {
            const code = url.split('chat.whatsapp.com/')[1].split('?')[0];
            const groupInfo = await sock.groupGetInviteInfo(code);
            
            if (groupInfo) {
                title = groupInfo.subject || 'WhatsApp Group';
                description = groupInfo.desc || `Group chat • ${groupInfo.size || 'Multiple'} members`;
            }
        } catch (e) {
            console.log('[linkPreview] Could not fetch group info:', e.message);
            title = 'WhatsApp Group Invite';
            description = 'Tap to join the group.';
        }
    } 
    // ─── 2. GENERAL WEBSITE SCRAPING ───
    else {
        try {
            const preview = await getLinkPreview(url, { 
                timeout: 8000, 
                headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" } 
            });

            if (preview) {
                title = preview.title || title;
                description = preview.description || description;
                previewUrl = preview.url || url;

                // Try to grab the image
                if (preview.images && preview.images.length > 0) {
                    try {
                        const imgRes = await axios.get(preview.images[0], { responseType: 'arraybuffer', timeout: 5000 });
                        jpegThumbnail = Buffer.from(imgRes.data);
                    } catch (e) {
                        console.log('[linkPreview] Image download failed, continuing without image:', e.message);
                    }
                }
            }
        } catch (err) {
            console.log('[linkPreview] Scraper failed, using fallback text:', err.message);
        }
    }

    // ─── 3. RETURN THE PREVIEW ───
    // Even if jpegThumbnail is null, returning the title and description
    // forces WhatsApp to render a nice text box.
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