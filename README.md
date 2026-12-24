# My Board Game Hobby

A static site for my board game collection: the shelf, my plays, and hunting for the games I want in Canada.
It replaces the old `my-board-game-collection` site.

## Run it

```sh
npm install && npm install --prefix pipeline
npm run data      # raw/ → public/data/site.json
npm run feed      # the data runs → public/data/feed/ (the Feed page)
npm run dev       # http://localhost:5173
npm run build     # static site in dist/
npm test && npm run test:pipeline
```

Needs Node 24 or newer, which runs the TypeScript scripts directly.

Fetch fresh data by hand (they write to `raw/` and `public/covers/`):

```sh
npm run fetch:collection     # BGG collection and plays, covers (BGG_USER, BGG_PASSWORD)
npm run fetch:want-to-buy    # our own store checks: Want to Buy (+ BGG Market listings for Want in Trade)
npm run fetch:traders        # Canadian traders (BGG_USER, BGG_PASSWORD)
npm run fetch:meepletracker
npm run fetch:metadata       # recommendations, designers, best-at
node pipeline/fetch-last-seen.js  # drops users BGG hasn't seen for 3 months (BGG_PASSWORD)
npm run fetch:buyers         # Canadians who want the games you list, and their lists (BGG_USER, BGG_PASSWORD)
```

## How it fits together

```
pipeline/                the fetchers and store checkers (Node, CommonJS), their tests, send-email.js
  lib/bgg-xml.js, bgg-http.js   how BGG is read: its XML and its requests
  validate-raw.js        refuses a fetch that lost most of its data
raw/                     what the fetchers write
  collection.xml         BGG collection
  collection-checked.json  when BGG was last read, changed or not
  plays/YYYY-MM.xml      BGG plays
  best-at.json, designers.json, game-overrides.json, recommendations.json
  availability.json      our own store checks for Want to Buy (+ BGG Market listings)
  meepletracker.json     extra stores; the only store prices for Like to Have and Thinking About
  fortrade.json          Canadian BGG users with my wanted games for trade
  buyers.json            my BGG listings and the Canadians who want those games
  people.json            those people's profiles, listings and lists
  last-seen.json         when BGG last saw each user; 3 months away and they're left out until they return
  skipped-sellers.json   BGG users to ignore everywhere: their listings, trades, wants and pages (add a name by hand, then run `node pipeline/purge-ignored.js`)
src/stores.json          the stores, ignored stores and exchange rates
scripts/build-data.ts    every rule about what to show; writes site.json, recommendations.json and people.json
scripts/build-feed.ts    the Feed: state/feed-archive.json (the old repo's runs) + this repo's history of raw/
scripts/digest.ts        the daily email, from the Feed
scripts/health.ts        the alert when a source stays broken
state/offer-history.json when each offer was first seen and its last price (for "new" and "price drop")
state/health.json, digest.json  failure streaks, when the last digest went out
public/covers/           small box covers
src/                     the site (Preact + Vite)
```

The site loads `public/data/site.json` up front, and `recommendations.json`, `people.json` and the Feed's
pages when they're opened. The data build converts prices to CAD and applies all the
rules: offers of $5 or less are wrong matches, skipped sellers and ignored stores are dropped, games only
on Want in Trade get no new-in-box offers, Like to Have and Thinking About get store prices from
MeepleTracker only, and our own store check wins over MeepleTracker for the same store.

## Pages

| Page | What it's for |
|---|---|
| Shelf (home) | Owned / Want to Play / For Sale (my BGG Marketplace listings); filters, "Pick for me"; sorted by name by default |
| Actions | What to do now: every wanted game that can be bought, new or used, easiest to get first; then who to sell to: people around Toronto who want my listings, and others who have a game I want. Hidden items come back when the deal changes |
| Feed | Every data run, newest first: in stock, out of stock, price changes, listings, traders. Filters, a "your last visit" marker, and "Load more" for older pages. Beside it: this month's plays, a game to play next, data health |
| Tier List | Owned games I rated, S (10) to F (1–2), by my BGG rating |
| Plays | Calendar tab: month calendar with covers, most played, first plays, last 12 months. History tab: when I last played each game (this month, earlier this year, last year) |
| Hunt | Want to Buy / Want in Trade / Like to Have / Thinking About, each its own tab, as cards; Want in Trade shows used prices only |
| Smart Buy | "Best way to buy": the cheapest whole order for the games you pick, with shipping (rules in `src/stores.json`, looked up by hand). Below it, in-stock Want to Buy and Like to Have games by store, basket total (no Want in Trade: used price only) |
| Market | BGG Market listings, from anyone in Canada, of games on Want to Buy and Want in Trade; Canadian traders; buyers for your listings |
| Person | A buyer, trader or seller (click any name): what you could offer them, and what of theirs you want |
| Discover | Recommendations based on the games I rate highest |
| Game | Everything about one game: facts, every offer by source, traders, plays |

Every filter is in the URL, so any view can be bookmarked.

## GitHub Actions

| Workflow | When | What |
|---|---|---|
| Collection | every 3 hours | BGG collection and plays, covers for new games |
| Stock | 4× a day | Want to Buy at every store, then a re-check of only what failed |
| Market | traders daily, MeepleTracker 4× a day | traders (and buyers) and MeepleTracker as two separate jobs |
| Buyers' lists | 4× a day, between Collection runs | each buyer's lists for their page: 30 minutes a run, BGG's XML API allows only ~30 collections a day, so each person is read monthly, those who want the most of your listings first |
| Metadata | weekly | recommendations, designers, best-at |
| Deploy | after each of the above, and on push | tests, site data, the Feed, the in-stock email, health alerts, publish to GitHub Pages |
| Digest | daily, 8 AM Toronto | price drops, new traders, new buyers, and yesterday's plays |
| CI | on pull requests | tests, typecheck and a build |
| Run now | by hand | pick any job above |

A fetched file that lost most of its entries is not committed, and the job fails (`pipeline/validate-raw.js`).
If it's still that low after 3 days, the drop is taken to be real and committed: nothing to do by hand.

Each data job commits its files to `raw/` with a message the Feed recognises ("chore: update wanted
game availability" and so on); the Feed is rebuilt from that history on every deploy.

Emails: in stock and new used copies of games on your lists right after the run that found them
(linked to the store or listing), the morning digest, a failed job, an expired BGG login, and a source
broken 3 checks in a row or without a successful check for too long (and when it works again). No "success" emails.

### Setting up the repo

1. Push this folder to a new GitHub repo, branch `main`. The first commit must not start with `chore:`,
   so the Feed takes it as the starting point, not as a run.
2. Settings → Pages → Source: **GitHub Actions**.
3. Settings → Secrets and variables → Actions: `BGG_PASSWORD`, `ICLOUD_EMAIL`, `ICLOUD_APP_PASSWORD`,
   `NOTIFICATION_EMAIL` (the same as the old repo).

   `BGG_PASSWORD` is **not** the BGG password: it is the value of the `bggpassword` cookie BGG sets when
   you log in (browser developer tools → Application → Cookies → boardgamegeek.com). BGG refuses the
   collection API without it. When it expires, Collection emails "BGG login expired, update
   BGG_PASSWORD" with these steps.
4. Actions → Deploy → Run workflow, for the first publish.
5. Turn off the old repo's workflows, so the stores aren't checked twice.
