// The Buy and Sell pages: one title and one row of tabs over several views.
import type { ComponentChildren } from 'preact';
import { Tabs } from './components.tsx';
import { href, type Route } from './lib/router.ts';

const SECTIONS = {
    buy: { title: 'Buy', tabs: [['', 'Best deals'], ['stores', 'By store'], ['wanted', 'By list'], ['used', 'Used'], ['traders', 'For trade']] },
    sell: { title: 'Sell', tabs: [['', 'People'], ['listings', 'My listings']] },
} as const;

/** Views with a "Toronto area" filter, which stays on when switching between them. */
const LOCAL = ['used', 'traders', 'listings'];

export function SectionHead({ route, children }: { route: Route; children?: ComponentChildren }) {
    const section = route.path[0] === 'sell' ? 'sell' : 'buy';
    const { title, tabs } = SECTIONS[section];
    const current = tabs.find(([key]) => key === route.path[1])?.[0] ?? '';
    const keep = (key: string): Record<string, string> => LOCAL.includes(key) && route.query.get('local') === '1' ? { local: '1' } : {};
    return (
        <div class="page-head">
            <div class="page-head__title">
                <h1>{title}</h1>
                <Tabs current={current} tabs={tabs.map(([key, label]) => ({ key, label, to: href(key ? `${section}/${key}` : section, keep(key)) }))} />
            </div>
            {children}
        </div>
    );
}
