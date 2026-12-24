import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentPath } from '../src/lib/addresses.ts';

test('old addresses open the page that replaced them', () => {
    const now = (path: string) => currentPath(path.split('/').filter(Boolean)).join('/');
    for (const [old, page] of [
        ['actions', 'buy'], ['smartbuy', 'buy/stores'], ['hunt', 'buy/wanted'], ['hunt/trade', 'buy/wanted/trade'],
        ['market', 'buy/used'], ['market/sellers', 'buy/used'], ['market/traders', 'buy/traders'], ['market/buyers', 'sell/listings'], ['today', 'feed'],
    ]) assert.equal(now(old), page);
    for (const same of ['', 'shelf/sale', 'tiers', 'buy/stores', 'sell', 'user/market', 'game/123']) assert.equal(now(same), same);
});
