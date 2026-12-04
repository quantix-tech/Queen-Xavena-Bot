// lib/blackmarket.js
import { SHOP_ITEMS } from './shopItems.js';

// Blackmarket items are 2-3x shop price but offer unique benefits
export const BLACKMARKET_ITEMS = {
    golden_crown: {
        id: 'golden_crown',
        name: '🏆 Golden Crown',
        price: 100000,
        description: 'Ultimate status symbol',
        type: 'cosmetic',
        rarity: 'Legendary'
    },
    diamond_shield: {
        id: 'diamond_shield',
        name: '💎 Diamond Shield',
        price: 8000,
        description: 'Blocks 3 robberies instead of 1',
        type: 'consumable',
        rarity: 'Epic'
    },
    super_laptop: {
        id: 'super_laptop',
        name: '💻 Super Laptop',
        price: 15000,
        description: '+60% work income instead of +30%',
        type: 'passive',
        rarity: 'Epic'
    },
    luck_potion: {
        id: 'luck_potion',
        name: '🍷 Luck Potion',
        price: 3000,
        description: '75% rob success + 25% gamble bonus for 1 hour',
        type: 'consumable',
        rarity: 'Rare'
    },
    ferrari: {
        id: 'ferrari',
        name: '🏎️ Ferrari',
        price: 300000,
        description: 'Supercar - 80% travel cost reduction',
        type: 'asset',
        rarity: 'Legendary'
    }
};

// Track when the blackmarket was last refreshed per group
const lastRefresh = new Map();

export function getBlackmarketItems() {
    return Object.values(BLACKMARKET_ITEMS);
}

export function getRarityColor(rarity) {
    switch (rarity) {
        case 'Legendary': return '#FFD700';
        case 'Epic': return '#9C27B0';
        case 'Rare': return '#2196F3';
        default: return '#888';
    }
}