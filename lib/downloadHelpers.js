import axios from 'axios';

export async function fetchGifBuffer(url) {
    try {
        const res = await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 20000,
            headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        
        const buffer = Buffer.from(res.data);
        if (buffer.length < 10 * 1024) throw new Error('Downloaded file is too small to be a GIF/Video.');
        
        return buffer;
    } catch (err) {
        throw new Error(`Failed to download media: ${err.message}`);
    }
}