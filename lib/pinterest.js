import pinterestScraper from 'pinterest-scraper-api';

export async function getCouplePics() {
    try {
        // Search for a larger pool to ensure we get two different images
        const results = await pinterestScraper.searchPinterest('matching couple profile picture', 10);
        
        if (!results || results.length < 2) {
            throw new Error('Not enough images found.');
        }

        // Shuffle and pick two distinct images
        const shuffled = results.sort(() => 0.5 - Math.random());
        const malePic = shuffled[0].imageUrl;
        const femalePic = shuffled[1].imageUrl;

        return { malePic, femalePic };
    } catch (error) {
        console.error('[pinterest] Search failed:', error.message);
        return null;
    }
}