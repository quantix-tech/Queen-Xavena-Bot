import axios from 'axios';

export async function getAnimeImage(category) {
    // Nekos.best requires a descriptive User-Agent header [citation:2]
    const headers = { 
        'User-Agent': 'QueenXavena/1.0 (WhatsApp Bot)' 
    };

    try {
        // Primary: Nekos.best
        const res = await axios.get(`https://nekos.best/api/v2/${category}`, { 
            headers, 
            timeout: 10000 
        });
        
        if (res.data?.results?.[0]?.url) {
            return res.data.results[0].url;
        }
        throw new Error('No URL in Nekos.best response');
        
    } catch (err) {
        console.warn(`[animeImages] Nekos.best failed for ${category}:`, err.message);
        
        // Fallback: Waifu.pics (might work occasionally)
        try {
            const fallback = await axios.get(`https://api.waifu.pics/sfw/${category}`, { 
                headers,
                timeout: 10000 
            });
            if (fallback.data?.url) return fallback.data.url;
        } catch (e) {
            console.warn(`[animeImages] Waifu.pics also failed:`, e.message);
        }
        
        throw new Error(`Failed to fetch ${category} image. All providers are down.`);
    }
}