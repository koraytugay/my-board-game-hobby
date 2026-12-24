// Pages that moved: their old addresses (bookmarks, links in sent emails) still open the right one.
const MOVED: Record<string, string[]> = {
    today: ['feed'],
    actions: ['buy'],
    smartbuy: ['buy', 'stores'],
    hunt: ['buy', 'wanted'],
    market: ['buy', 'used'],
    'market/sellers': ['buy', 'used'],
    'market/traders': ['buy', 'traders'],
    'market/buyers': ['sell', 'listings'],
};

export function currentPath(path: string[]): string[] {
    const two = MOVED[path.slice(0, 2).join('/')];
    if (path.length > 1 && two) return [...two, ...path.slice(2)];
    const one = MOVED[path[0]];
    return one ? [...one, ...path.slice(1)] : path;
}
