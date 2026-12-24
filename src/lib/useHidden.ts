import { useState } from 'preact/hooks';

const KEY = 'actionsHidden';

function load(): Set<string> {
    try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]')); } catch { return new Set(); }
}

/** Hidden deals and people, remembered in this browser. `items` is null while loading; when not `complete`, none are forgotten. */
export function useHidden<T extends { key: string }>(kind: 'buy' | 'person', items: T[] | null, complete = true) {
    const [hidden, setHidden] = useState(load);
    const [showHidden, setShowHidden] = useState(false);
    const toggle = (key: string) => {
        const next = new Set(hidden);
        if (!next.delete(key)) next.add(key);
        // Forget those of this kind that no longer exist.
        const current = items && complete && new Set(items.map(i => i.key));
        const kept = new Set([...next].filter(k => !current || !k.startsWith(`${kind}|`) || current.has(k)));
        localStorage.setItem(KEY, JSON.stringify([...kept]));
        setHidden(kept);
    };
    return {
        isHidden: (key: string) => hidden.has(key), toggle, showHidden, setShowHidden,
        visible: (items ?? []).filter(i => showHidden || !hidden.has(i.key)),
        count: (items ?? []).filter(i => hidden.has(i.key)).length,
    };
}
