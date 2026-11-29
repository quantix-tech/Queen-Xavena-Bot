import axios from 'axios';

export async function getAnimeImage(category, options = {}) {
    try {
        // Using a free public anime image API
        const res = await axios.get(`https://api.waifu.pics/sfw/${category}`, { timeout: 10000 });
        if (res.data && res.data.url) return res.data.url;
        throw new Error('API returned no image URL');
    } catch (err) {
        // Fallback to another API if the first fails
        try {
            const fallback = await axios.get(`https://nekos.best/api/v2/${category}`, { timeout: 10000 });
            if (fallback.data?.results?.[0]?.url) return fallback.data.results[0].url;
        } catch (e) {}
        
        throw new Error(`Failed to fetch ${category} image.`);
    }
}