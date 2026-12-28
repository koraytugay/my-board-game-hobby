import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import './styles.css';
import type { SiteData } from './types.ts';
import { useRoute, href } from './lib/router.ts';
import { ago } from './lib/games.ts';
import { Deals } from './pages/Deals.tsx';
import { SellTo } from './pages/SellTo.tsx';
import { Feed } from './pages/Feed.tsx';
import { Shelf } from './pages/Shelf.tsx';
import { Plays } from './pages/Plays.tsx';
import { Hunt } from './pages/Hunt.tsx';
import { Market } from './pages/Market.tsx';
import { SmartBuy } from './pages/SmartBuy.tsx';
import { Discover } from './pages/Discover.tsx';
import { GamePage } from './pages/Game.tsx';
import { PersonPage } from './pages/Person.tsx';
import { Tiers } from './pages/Tiers.tsx';

const NAV = [
    ['feed', 'Feed'],
    ['shelf', 'Shelf'],
    ['buy', 'Buy'],
    ['sell', 'Sell'],
    ['tiers', 'Tier List'],
    ['plays', 'Plays'],
    ['discover', 'Discover'],
] as const;

/**
 * "Since your last visit": the previous visit that was at least 3 hours before this one,
 * so reloading the page doesn't empty the feed. A week back on the first visit.
 */
function sinceLastVisit(): string {
    const now = Date.now();
    const stored = JSON.parse(localStorage.getItem('visits') ?? '{}') as { current?: number; previous?: number };
    if (!stored.current || now - stored.current > 3 * 3_600_000) {
        stored.previous = stored.current;
        stored.current = now;
        localStorage.setItem('visits', JSON.stringify(stored));
    }
    return new Date(stored.previous ?? now - 7 * 86_400_000).toISOString();
}

const since = sinceLastVisit();

function App() {
    const route = useRoute();
    const [data, setData] = useState<SiteData | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        fetch('data/site.json', { cache: 'no-cache' })
            .then(r => (r.ok ? r.json() : Promise.reject(new Error(`data/site.json: HTTP ${r.status}`))))
            .then(setData)
            .catch(e => setError(String(e.message ?? e)));
    }, []);

    useEffect(() => scrollTo(0, 0), [route.path.join('/')]);

    const [section = 'feed', tab] = route.path;
    const failing = data?.health.filter(h => !h.ok) ?? [];
    // Newest stock check; the build time says nothing about how fresh the data is.
    const checked = data?.health.filter(h => h.name !== 'BGG collection & plays').map(h => h.checked ?? '').sort().pop() || null;

    let page;
    if (error) page = <div class="page"><div class="panel panel__body">Could not load the data: {error}. Run <code>npm run data</code>.</div></div>;
    else if (!data) page = <div class="loading">Loading…</div>;
    else if (section === 'buy') {
        if (tab === 'stores') page = <SmartBuy data={data} route={route} />;
        else if (tab === 'wanted') page = <Hunt data={data} route={route} since={since} />;
        else if (tab === 'used' || tab === 'traders') page = <Market key={tab} data={data} route={route} tab={tab === 'used' ? 'sellers' : 'traders'} />;
        else page = <Deals data={data} route={route} since={since} />;
    } else if (section === 'sell') page = tab === 'listings' ? <Market data={data} route={route} tab="buyers" /> : <SellTo data={data} route={route} />;
    else if (section === 'tiers') page = <Tiers data={data} />;
    else if (section === 'plays') page = <Plays data={data} route={route} />;
    else if (section === 'discover') page = <Discover route={route} />;
    else if (section === 'game') page = <GamePage data={data} id={route.path[1]} />;
    else if (section === 'user') page = <PersonPage key={route.path[1]} data={data} name={decodeURIComponent(route.path[1] ?? '')} />;
    else if (section === 'shelf') page = <Shelf data={data} route={route} />;
    else page = <Feed data={data} since={since} route={route} />;

    return (
        <>
            <header class="topbar">
                <div class="topbar__inner">
                    <a class="brand" href={href('feed')}>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                            <rect x="3" y="3" width="18" height="18" rx="4" />
                            <circle cx="8.5" cy="8.5" r="1.3" fill="currentColor" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /><circle cx="15.5" cy="15.5" r="1.3" fill="currentColor" />
                        </svg>
                        My Board Game Hobby
                    </a>
                    <nav class="nav" aria-label="Main">
                        {NAV.map(([key, label]) => (
                            <a href={href(key)} aria-current={section === key ? 'page' : undefined}>{label}</a>
                        ))}
                    </nav>
                    {data && (
                        <a class="sync" href={href('feed')} title={[`Stock checked ${ago(checked)}`, ...failing.map(f => `${f.name}: ${f.note || 'failed'}`)].join('\n')}>
                            <span class={`dot${failing.length ? ' dot--warn' : ''}`} />
                            {failing.length ? `${failing.length} failing` : 'All OK'}
                        </a>
                    )}
                </div>
            </header>
            {page}
            {/* Required by BGG's XML API terms on every public page: the logo, legible, linking to BGG. */}
            <footer class="footer">
                <a href="https://boardgamegeek.com" target="_blank" rel="noopener">
                    <img src="powered-by-bgg.svg" width="180" height="40" alt="Powered by BGG" />
                </a>
                <a class="small muted" href="https://boardgameprices.co.uk" target="_blank" rel="noopener">Some store prices from BoardGamePrices.co.uk</a>
            </footer>
        </>
    );
}

render(<App />, document.getElementById('app')!);
