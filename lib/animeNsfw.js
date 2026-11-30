const API_URL = 'https://nekobot.xyz/api/image';
const REQUEST_TIMEOUT_MS = 15000;

async function fetchAnimeImage(type) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        const res = await fetch(`${API_URL}?type=${encodeURIComponent(type)}`, {
            headers: { accept: 'application/json' },
            signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Nekobot returned HTTP ${res.status}`);
        const payload = await res.json();
        const imageUrl = typeof payload?.message === 'string' ? payload.message : payload?.url;
        if (!payload?.success || !/^https?:\/\//i.test(imageUrl || '')) {
            throw new Error('Nekobot returned no usable image URL');
        }
        return imageUrl;
    } finally {
        clearTimeout(timer);
    }
}

export async function sendAnimeNsfw({ sock, msg, from, reply }, type) {
    try {
        const imageUrl = await fetchAnimeImage(type);
        await sock.sendMessage(from, {
            image: { url: imageUrl },
            caption: `🔞 *${type}*\n\n> AnimeNSFW`,
        }, { quoted: msg });
    } catch (error) {
        console.error(`[anime-nsfw:${type}]`, error.message);
        await reply('❌ The Anime service is temporarily unavailable. Please try again later.');
    }
}