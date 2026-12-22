// Data only one page needs, fetched when that page is first opened.
import { useEffect, useState } from 'preact/hooks';

const loaded = new Map<string, unknown>();

export function useJson<T>(url: string): { data: T | null; error: string } {
    const [data, setData] = useState<T | null>((loaded.get(url) as T) ?? null);
    const [error, setError] = useState('');
    useEffect(() => {
        if (loaded.has(url)) return;
        fetch(url, { cache: 'no-cache' })
            .then(r => (r.ok ? r.json() : Promise.reject(new Error(`${url}: HTTP ${r.status}`))))
            .then((d: T) => { loaded.set(url, d); setData(d); })
            .catch(e => setError(String(e.message ?? e)));
    }, [url]);
    return { data, error };
}
