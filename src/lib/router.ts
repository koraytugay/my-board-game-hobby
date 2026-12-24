// Hash routing (#/shelf?p=2), so the static site works on GitHub Pages without server rewrites.
// Filters live in the query string: every view can be bookmarked and Back works.
import { useEffect, useState } from 'preact/hooks';
import { currentPath } from './addresses.ts';

export interface Route {
    path: string[];
    query: URLSearchParams;
}

function parse(): Route {
    const hash = location.hash.replace(/^#\/?/, '');
    const [path, query = ''] = hash.split('?');
    return { path: currentPath(path.split('/').filter(Boolean)), query: new URLSearchParams(query) };
}

export function useRoute(): Route {
    const [route, setRoute] = useState(parse);
    useEffect(() => {
        const onChange = () => setRoute(parse());
        addEventListener('hashchange', onChange);
        return () => removeEventListener('hashchange', onChange);
    }, []);
    return route;
}

export function href(path: string, query?: URLSearchParams | Record<string, string>): string {
    const q = new URLSearchParams(query as Record<string, string>).toString();
    return `#/${path}${q ? `?${q}` : ''}`;
}

export function navigate(path: string, query?: URLSearchParams | Record<string, string>) {
    location.hash = href(path, query);
}

/** Changes query values of the current route without adding history entries for each keystroke. */
export function setQuery(route: Route, changes: Record<string, string | null>, replace = true) {
    const q = new URLSearchParams(route.query);
    for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') q.delete(key);
        else q.set(key, value);
    }
    const next = href(route.path.join('/'), q);
    if (replace) history.replaceState(null, '', next);
    else history.pushState(null, '', next);
    dispatchEvent(new HashChangeEvent('hashchange'));
}

export function getList(query: URLSearchParams, key: string): string[] {
    return (query.get(key) ?? '').split(',').filter(Boolean);
}

export function toggleInList(list: string[], value: string): string {
    return (list.includes(value) ? list.filter(v => v !== value) : [...list, value]).join(',');
}
