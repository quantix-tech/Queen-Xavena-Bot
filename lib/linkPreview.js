import axios from 'axios';
import sharp from 'sharp';
import { getLinkPreview } from 'link-preview-js';
import { prepareWAMessageMedia, extractImageThumb } from '@itsliaaa/baileys';

const logger = {
    debug: (tag, msg) => console.log(`[${tag}] ${msg}`),
    warn: (tag, msg) => console.warn(`[${tag}] ${msg}`),
    error: (tag, msg) => console.error(`[${tag}] ${msg}`)
};

const URL_RE = /https?:\/\/[^\s]+/i;

export function detectFirstUrl(text) {
    if (typeof text !== 'string' || !text) return null;
    const match = text.match(URL_RE);
    return match ? match[0].replace(/[).,!?]+$/, '') : null;
}

export function isWhatsAppGroupLink(url) {
    return typeof url === 'string' && /chat\.whatsapp\.com\//i.test(url);
}

const INVITE_CODE_RE = /chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]+)/i;
const CHANNEL_CODE_RE = /(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i;
const IMAGE_EXT_RE = /\.(jpe?g|png|gif|webp|bmp|svg)(\?|$)/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov|mkv|m4v)(\?|$)/i;

const inviteMetaCache = new Map();
const channelMetaCache = new Map();
const pageMetaCache = new Map();

function decodeHtmlEntities(str) {
    if (!str) return str;
    return String(str)
        .replace(/&#x([0-9a-fA-F]+);/gi, (_, h) => {
            try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; }
        })
        .replace(/&#(\d+);/g, (_, n) => {
            try { return String.fromCodePoint(parseInt(n, 10)); } catch { return ''; }
        })
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&apos;/g, "'")
        .replace(/\s+/g, ' ').trim();
}

export function isWhatsAppChannelLink(url) {
    return typeof url === 'string' && CHANNEL_CODE_RE.test(url);
}

export function isDirectImageUrl(url) {
    return typeof url === 'string' && IMAGE_EXT_RE.test(url.split('?')[0]);
}

export function isDirectVideoUrl(url) {
    return typeof url === 'string' && VIDEO_EXT_RE.test(url.split('?')[0]);
}

export function extractInviteCode(url) {
    if (!url) return null;
    const m = String(url).match(INVITE_CODE_RE);
    return m ? m[1] : null;
}

export function extractChannelCode(url) {
    if (!url) return null;
    const m = String(url).match(CHANNEL_CODE_RE);
    return m ? m[1] : null;
}

export function classifyUrl(url) {
    if (!url) return 'unknown';
    if (isWhatsAppGroupLink(url)) return 'wa-invite';
    if (isWhatsAppChannelLink(url)) return 'wa-channel';
    if (isDirectImageUrl(url)) return 'image';
    if (isDirectVideoUrl(url)) return 'video';
    return 'website';
}

async function fetchGroupPictureUrl(sock, jid) {
    if (!jid || !sock || typeof sock.profilePictureUrl !== 'function') return null;
    for (const type of ['image', 'preview']) {
        try {
            const url = await sock.profilePictureUrl(jid, type);
            if (url && typeof url === 'string') return url;
        } catch (err) {
            logger.debug('linkPreview', `profilePictureUrl(${type}) ${jid}: ${err.message}`);
        }
    }
    return null;
}

function mediaRefToUrl(ref) {
    if (ref == null) return null;
    if (typeof ref === 'string') {
        const s = ref.trim();
        if (!s) return null;
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith('/')) return `https://pps.whatsapp.net${s}`;
        if (s.startsWith('pps.whatsapp.net') || s.startsWith('mmg.whatsapp.net')) return `https://${s}`;
        return `https://pps.whatsapp.net/${s.replace(/^\//, '')}`;
    }
    if (typeof ref === 'object') {
        if (typeof ref.url === 'string' && ref.url.trim()) return mediaRefToUrl(ref.url);
        if (typeof ref.eurl === 'string' && ref.eurl.trim()) return mediaRefToUrl(ref.eurl);
        const dp = ref.directPath || ref.direct_path;
        if (typeof dp === 'string' && dp.trim()) return mediaRefToUrl(dp);
    }
    return null;
}

async function resolveInviteGroupMetadata(sock, inviteUrl) {
    const code = extractInviteCode(inviteUrl);
    const empty = { title: null, description: null, imageUrl: null, groupJid: null, inviteCode: code };
    if (!code) return empty;

    const cached = inviteMetaCache.get(code);
    if (cached && (cached.imageUrl || !cached.title)) return cached;

    let title = cached?.title || null;
    let description = cached?.description || null;
    let groupJid = cached?.groupJid || null;
    let imageUrl = cached?.imageUrl || null;

    if (!imageUrl) {
        try {
            const scraped = await scrapePageMetadata(`https://chat.whatsapp.com/${code}`);
            if (scraped.imageUrl) imageUrl = scraped.imageUrl;
        } catch (err) {}
    }

    if (sock && typeof sock.groupGetInviteInfo === 'function') {
        try {
            const info = await sock.groupGetInviteInfo(code);
            groupJid = info?.id || groupJid;
            title = info?.subject || title;
            const size = typeof info?.size === 'number' ? info.size : null;
            description = description || (size != null ? `WhatsApp Group · ${size} members` : 'Join our WhatsApp group');
            if (!imageUrl) {
                imageUrl = mediaRefToUrl(info?.picture) || mediaRefToUrl(info?.profilePictureUrl) || mediaRefToUrl(info?.imgUrl) || null;
            }
        } catch (err) {
            logger.debug('linkPreview', `groupGetInviteInfo failed for ${code}: ${err.message}`);
        }
    }

    if (!imageUrl && groupJid) {
        imageUrl = await fetchGroupPictureUrl(sock, groupJid);
    }

    if (!title && !imageUrl) {
        inviteMetaCache.set(code, empty);
        return empty;
    }

    const resolved = { title, description: description || 'Join our WhatsApp group', imageUrl, groupJid, inviteCode: code };
    inviteMetaCache.set(code, resolved);
    return resolved;
}

function pickChannelTitle(meta) {
    if (!meta || typeof meta !== 'object') return null;
    if (typeof meta.name === 'string' && meta.name.trim()) return meta.name.trim();
    if (typeof meta.subject === 'string' && meta.subject.trim()) return meta.subject.trim();
    const tm = meta.thread_metadata;
    if (tm && typeof tm === 'object') {
        if (typeof tm.name === 'string' && tm.name.trim()) return tm.name.trim();
        if (tm.name && typeof tm.name === 'object' && typeof tm.name.text === 'string' && tm.name.text.trim()) {
            return tm.name.text.trim();
        }
    }
    return null;
}

function pickChannelDescription(meta) {
    if (!meta || typeof meta !== 'object') return null;
    if (typeof meta.description === 'string' && meta.description.trim()) return meta.description.trim();
    const tm = meta.thread_metadata;
    if (tm && typeof tm === 'object') {
        if (typeof tm.description === 'string' && tm.description.trim()) return tm.description.trim();
        if (tm.description && typeof tm.description === 'object' && typeof tm.description.text === 'string' && tm.description.text.trim()) {
            return tm.description.text.trim();
        }
    }
    return null;
}

function pickChannelImageRef(meta) {
    if (!meta || typeof meta !== 'object') return null;
    const candidates = [meta.picture, meta.preview];
    const tm = meta.thread_metadata;
    if (tm && typeof tm === 'object') candidates.push(tm.picture, tm.preview);
    for (const c of candidates) {
        if (c != null) return c;
    }
    return null;
}

async function resolveChannelMetadata(sock, channelUrl) {
    const code = extractChannelCode(channelUrl);
    const empty = { title: null, description: null, imageUrl: null, channelId: null, inviteCode: code };
    if (!code) return empty;

    if (channelMetaCache.has(code)) {
        const cached = channelMetaCache.get(code);
        if (cached && ((cached.title && cached.title !== 'WhatsApp Channel') || cached.imageUrl)) return cached;
    }

    let title = null, description = null, imageUrl = null, channelId = null;

    if (sock && typeof sock.newsletterMetadata === 'function') {
        try {
            const meta = await sock.newsletterMetadata('invite', code);
            if (meta) {
                title = pickChannelTitle(meta) || title;
                description = pickChannelDescription(meta) || description;
                channelId = meta.id || (meta.thread_metadata && meta.thread_metadata.id) || channelId;
                if (channelId && !String(channelId).includes('@')) channelId = String(channelId) + '@newsletter';
                imageUrl = mediaRefToUrl(pickChannelImageRef(meta)) || imageUrl;
                if (!imageUrl && channelId && typeof sock.profilePictureUrl === 'function') {
                    for (const type of ['image', 'preview']) {
                        try {
                            const u = await sock.profilePictureUrl(channelId, type);
                            if (u && typeof u === 'string') { imageUrl = u; break; }
                        } catch (_) {}
                    }
                }
            }
        } catch (err) {
            logger.debug('linkPreview', `newsletterMetadata failed for ${code}: ${err.message}`);
        }
    }

    if (!title || !imageUrl) {
        try {
            const scraped = await scrapePageMetadata(`https://www.whatsapp.com/channel/${code}`);
            if (scraped) {
                if (!title && scraped.title) title = scraped.title;
                if (!description && scraped.description) description = scraped.description;
                if (!imageUrl && scraped.imageUrl) imageUrl = scraped.imageUrl;
            }
        } catch (err) {}
    }

    if (title) {
        title = decodeHtmlEntities(title).replace(/\s*-\s*WhatsApp channel\s*$/i, '').trim();
        if (title.length > 100) title = title.slice(0, 97) + '...';
    }

    const resolved = { title: title || null, description: description || null, imageUrl: imageUrl || null, channelId: channelId || null, inviteCode: code };
    if ((resolved.title && resolved.title !== 'WhatsApp Channel') || resolved.imageUrl) {
        channelMetaCache.set(code, resolved);
    }
    return resolved;
}

function metaFromHtml(html, baseUrl) {
    const empty = { title: null, description: null, imageUrl: null, siteName: null };
    if (!html) return empty;
    const pick = (re) => {
        const m = html.match(re);
        return m && m[1] ? decodeHtmlEntities(m[1]) : null;
    };
    const title = pick(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']*)["']/is) || pick(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const description = pick(/<meta[^>]+property=["']og:description["'][^>]*content=["']([^"']*)["']/is) || pick(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/is);
    let imageUrl = pick(/<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']*)["']/is);
    const siteName = pick(/<meta[^>]+property=["']og:site_name["'][^>]*content=["']([^"']*)["']/is);

    if (imageUrl) {
        imageUrl = imageUrl.replace(/&amp;/g, '&').trim();
        if (!/^https?:\/\//i.test(imageUrl)) {
            try { imageUrl = new URL(imageUrl, baseUrl).href; } catch (_) { imageUrl = null; }
        }
    }
    let cleanTitle = title || null;
    if (cleanTitle) {
        cleanTitle = cleanTitle.replace(/\s*-\s*WhatsApp channel\s*$/i, '').trim();
        if (cleanTitle.length > 100) cleanTitle = cleanTitle.slice(0, 97) + '...';
    }
    return { title: cleanTitle, description: description || null, imageUrl: imageUrl || null, siteName: siteName || null };
}

async function scrapePageMetadata(url) {
    const empty = { title: null, description: null, imageUrl: null, siteName: null };
    if (!url || typeof url !== 'string') return empty;
    if (pageMetaCache.has(url)) return pageMetaCache.get(url);

    try {
        const info = await getLinkPreview(url, { timeout: 8000 });
        if (info && info.title) {
            const resolved = {
                title: info.title || null,
                description: info.description || null,
                imageUrl: info.images?.[0] || null,
                siteName: info.siteName || null
            };
            pageMetaCache.set(url, resolved);
            return resolved;
        }
    } catch (err) {
        logger.debug('linkPreview', `link-preview-js scrape failed for ${url}: ${err.message}`);
    }

    try {
        const res = await axios.get(url, {
            timeout: 8000,
            maxContentLength: 2 * 1024 * 1024,
            responseType: 'text',
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0' },
            validateStatus: (s) => s >= 200 && s < 400
        });
        const html = typeof res.data === 'string' ? res.data : String(res.data || '');
        const resolved = metaFromHtml(html, url);
        pageMetaCache.set(url, resolved);
        return resolved;
    } catch (err) {
        logger.debug('linkPreview', `OG fallback fetch failed for ${url}: ${err.message}`);
        pageMetaCache.set(url, empty);
        return empty;
    }
}

async function getCompressedJpegThumbnail(source) {
    try {
        let raw;
        if (Buffer.isBuffer(source)) {
            raw = source;
        } else {
            const { data } = await axios.get(source, { responseType: 'arraybuffer', timeout: 8000 });
            raw = Buffer.from(data);
        }
        return await sharp(raw).resize(720, 720, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    } catch (err) {
        logger.debug('linkPreview', `thumbnail conversion failed (${err.message})`);
        return null;
    }
}

async function getHighQualityThumbnail(sock, imageSource) {
    if (!sock?.waUploadToServer) return undefined;
    try {
        let imageInput;
        if (Buffer.isBuffer(imageSource)) {
            imageInput = imageSource;
        } else if (typeof imageSource === 'string' && /^https?:\/\//i.test(imageSource)) {
            const { data } = await axios.get(imageSource, {
                responseType: 'arraybuffer', timeout: 20000, maxRedirects: 5,
                headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', Accept: 'image/*,*/*' },
                validateStatus: (s) => s >= 200 && s < 400
            });
            imageInput = Buffer.from(data);
        } else {
            return undefined;
        }

        if (!Buffer.isBuffer(imageInput) || imageInput.length < 200) return undefined;

        try {
            imageInput = await sharp(imageInput).resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
        } catch (_) {}

        const prepared = await prepareWAMessageMedia(
            { image: imageInput },
            { upload: sock.waUploadToServer, mediaTypeOverride: 'thumbnail-link' }
        );
        const imageMessage = prepared?.imageMessage;
        if (!imageMessage?.directPath || !imageMessage?.mediaKey) {
            logger.warn('linkPreview', 'highQualityThumbnail upload returned incomplete media keys');
            return undefined;
        }
        return imageMessage;
    } catch (err) {
        logger.warn('linkPreview', 'highQualityThumbnail upload failed: ' + (err.message || err));
        return undefined;
    }
}

export async function buildLinkPreview(url, sock = null, overrides = {}) {
    let title = overrides.title || null;
    let description = overrides.description || null;
    let imageSource = overrides.thumbnail || null;

    const kind = classifyUrl(url);
    let baileysJpeg = null;
    let baileysHq = null;

    if (kind === 'wa-invite' && (!title || !imageSource)) {
        const inviteMeta = await resolveInviteGroupMetadata(sock, url);
        title = title || inviteMeta.title;
        description = description || inviteMeta.description || 'Join our WhatsApp group';
        imageSource = imageSource || inviteMeta.imageUrl;
    } else if (kind === 'wa-channel' && (!title || !imageSource)) {
        const channelMeta = await resolveChannelMetadata(sock, url);
        title = title || channelMeta.title;
        description = description || channelMeta.description || 'WhatsApp Channel';
        imageSource = imageSource || channelMeta.imageUrl;
    } else if (kind === 'image' && !imageSource) {
        title = title || url;
        description = description || '';
        imageSource = imageSource || url;
    } else if (kind !== 'wa-invite' && kind !== 'wa-channel' && (!title || !description || !imageSource)) {
        const scraped = await scrapePageMetadata(url);
        title = title || scraped.title || url;
        description = description || scraped.description || '';
        imageSource = imageSource || scraped.imageUrl;
    }

    if (kind === 'wa-invite') {
        title = title || 'WhatsApp Group';
        description = description || 'Join our WhatsApp group';
    } else if (kind === 'wa-channel') {
        title = title || 'WhatsApp Channel';
        description = description || (title && title !== 'WhatsApp Channel' ? title : 'Follow this channel on WhatsApp');
    }

    const result = {
        'matched-text': url,
        title,
        description,
        previewType: 0,
        linkPreviewMetadata: {
            linkMediaDuration: 0,
            socialMediaPostType: 0
        }
    };

    if (baileysJpeg) result.jpegThumbnail = baileysJpeg;
    if (baileysHq) result.highQualityThumbnail = baileysHq;

    if (imageSource && !result.jpegThumbnail) {
        const jpeg = await getCompressedJpegThumbnail(imageSource);
        if (jpeg) result.jpegThumbnail = jpeg;
    }
    
    if (imageSource && !result.highQualityThumbnail) {
        const hq = await getHighQualityThumbnail(sock, imageSource);
        if (hq) result.highQualityThumbnail = hq;
    }

    return result;
}