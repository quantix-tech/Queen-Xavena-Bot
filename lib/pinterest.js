import * as Pinterest from '@zanixongroup/pinterest-scraper';

export async function getCouplePics() {
    try {
        // Search for pins. The package supports searching up to 80+ pins.
        const results = await Pinterest.search('matching couple profile picture');
        
        // The structure returns an array of pins. We need to extract the image URLs.
        // Based on the docs, the image URL is usually in the `post` or `image` field.
        if (!results || results.length < 2) {
            throw new Error('Not enough images found.');
        }

        // Shuffle and pick two distinct images
        const shuffled = results.sort(() => 0.5 - Math.random());
        
        // The exact field name might be 'post' or 'image' depending on the result type.
        // We'll try to grab the highest resolution one.
        const malePic = shuffled[0].post || shuffled[0].image;
        const femalePic = shuffled[1].post || shuffled[1].image;

        if (!malePic || !femalePic) {
            throw new Error('Could not extract image URLs from results.');
        }

        return { malePic, femalePic };
    } catch (error) {
        console.error('[pinterest] Search failed:', error.message);
        return null;
    }
}