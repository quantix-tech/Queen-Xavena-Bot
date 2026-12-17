import axios from 'axios';
import FormData from 'form-data';
import { getPrefix } from '../../lib/config.js';

// ─── UPLOADER FALLBACK CHAIN ───
// Same two endpoints the session generator uses. Overridable via env vars.
const UPLOADER_ENDPOINTS = [
    process.env.MEDIA_UPLOADER_1 || 'https://xaven-uploader.onrender.com/upload',
    process.env.MEDIA_UPLOADER_2 || 'https://xaven-uploader2.onrender.com/upload'
].filter(Boolean);

// Accept whatever field the uploader uses for the returned URL
function extractUrl(data) {
    if (!data || typeof data !== 'object') return null;
    return data.url || data.downloadUrl || data.download_url || data.link || null;
}

// Tries every uploader in order. Fresh FormData per attempt.
async function uploadBuffer(buffer, filename) {
    let lastError = null;

    for (let i = 0; i < UPLOADER_ENDPOINTS.length; i++) {
        const endpoint = UPLOADER_ENDPOINTS[i];
        console.log(`[url] Upload attempt ${i + 1}/${UPLOADER_ENDPOINTS.length}: ${endpoint}`);

        try {
            // Fresh FormData per attempt — safe to reuse the same Buffer
            // across retries (unlike a file stream, a Buffer isn't consumed).
            const form = new FormData();
            form.append('file', buffer, { filename });

            const response = await axios.post(endpoint, form, {
                headers: { ...form.getHeaders() },
                maxContentLength: Infinity,
                maxBodyLength: Infinity,
                timeout: 120000 // Handles Render cold starts
            });

            const url = extractUrl(response.data);
            if (url) {
                console.log(`[url] Upload succeeded via ${endpoint}`);
                return { url, uploader: endpoint, wasFallback: i > 0 };
            }

            lastError = new Error('Uploader returned no URL in response.');
            console.error(`[url] ${endpoint} responded but had no URL`);
        } catch (err) {
            lastError = err;
            console.error(`[url] Upload failed on ${endpoint}:`, err.message);
        }
    }

    throw lastError || new Error('All uploaders failed.');
}

export default {
    command: 'url',
    aliases: ['tourl', 'upload'],
    description: 'Upload replied media and get a direct URL',
    category: 'Tools',
    ownerOnly: false,
    usage: 'url (reply to media)',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();

        if (!ctx.quoted) {
            return ctx.reply(`🔗 *URL Uploader*\n\nReply to an image, video, or document with \`${prefix}url\`.`);
        }

        const media = await ctx.getMedia();
        if (!media) {
            return ctx.reply('❌ Failed to download the replied media.');
        }

        await ctx.reply(`⏳ _Uploading..._`);

        try {
            // Determine a filename and extension based on mimetype
            let ext = 'bin';
            if (media.isImage) ext = 'jpg';
            else if (media.isVideo) ext = 'mp4';
            else if (media.isAudio) ext = 'mp3';
            else if (media.mimetype) {
                const parts = media.mimetype.split('/');
                if (parts.length > 1) ext = parts[1].split(';')[0];
            }

            const filename = `file_${Date.now()}.${ext}`;
            const { url, wasFallback } = await uploadBuffer(media.buffer, filename);

            await ctx.reply(
                `✅ *Upload Successful*\n\n` +
                `🔗 *URL:* ${url}` +
                (wasFallback ? `\n\n_⚡ Uploaded via backup server._` : '')
            );

        } catch (err) {
            console.error('URL Upload error:', err.message);
            await ctx.reply(`❌ *Upload Failed*\n\nCould not upload the media.\n_Error: ${err.message}_`);
        }
    }
};