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

Fetch fresh data by hand (they write to `raw/` and `public/covers/`). `BGG_API_TOKEN` and `BGG_PASSWORD`
can go in a `.env` file at the root of the repo, which git ignores:

```sh
npm run fetch:collection     # BGG collection and plays, covers (BGG_API_TOKEN)
npm run fetch:want-to-buy    # our own store checks: Want to Buy (+ BGG Market listings for Want in Trade)
npm run fetch:asking-prices  # what BGG sellers ask for the games you want (BGG_API_TOKEN)
npm run fetch:traders        # Canadian traders (BGG_PASSWORD)
npm run fetch:meepletracker
npm run fetch:boardgameprices  # stores that ship to Canada, mostly in Europe
npm run fetch:metadata       # recommendations, designers, best-at (BGG_API_TOKEN)
node pipeline/fetch-last-seen.js  # drops users BGG hasn't seen for a month (BGG_API_TOKEN)
npm run fetch:buyers         # Canadians who want the games you list, and their lists (BGG_API_TOKEN, BGG_PASSWORD)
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
  meepletracker.json     extra stores, also for Like to Have and Thinking About
  boardgameprices.json   in-stock offers from BoardGamePrices, with shipping to Canada but without store names
  fortrade.json          Canadian BGG users with my wanted games for trade
  buyers.json            my BGG listings and the Canadians who want those games
  asking-prices.json     what BGG Marketplace sellers ask for the games on my lists, for the "Good price" labels
  people.json            those people's profiles, listings and lists
  last-seen.json         when BGG last saw each user; a month away and they're left out until they return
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
MeepleTracker and BoardGamePrices only, and our own store check wins over MeepleTracker for the same store.
BoardGamePrices gives one offer per game and country, the cheapest with shipping. It can
be a store we also check ourselves: they don't name theirs. It must be linked to where its data is shown: the footer and the offers do that.
Offers are compared with what BGG sellers asked in the last 2 years. "Good price" is in the cheapest quarter and
20% or more under the middle one (Canadian offers only); "High price" is in the dearest quarter and 25% or more
over it. Games with fewer than 5 such listings get no label.

## Pages

| Page | What it's for |
|---|---|
| Feed (home) | Every data run, newest first: in stock, out of stock, price changes, listings, traders. Filters, a "your last visit" marker, and "Load more" for older pages. Beside it: this month's plays, a game to play next, data health |
| Shelf | Owned / Want to Play / For Sale (my BGG Marketplace listings); filters, "Pick for me"; sorted by name by default |
| Buy | **Best deals**: every wanted game that can be bought, new or used, easiest to get first; hidden ones come back when the deal changes. **By store**: "Best way to buy", the cheapest whole order for the games you pick, with shipping (rules in `src/stores.json`, looked up by hand), then in-stock Want to Buy and Like to Have games by store, with a basket total. **By list**: Want to Buy / Want in Trade / Like to Have / Thinking About as cards; Want in Trade shows used prices only. **Used**: BGG Market listings from anyone in Canada. **For trade**: Canadian traders |
| Sell | **People**: who to message about my listings, around Toronto first, then others who have a game I want. **My listings**: each one with everyone in Canada who wants it |
| Tier List | Owned games I rated, S (10) to F (1–2), by my BGG rating |
| Plays | Calendar tab: month calendar with covers, most played, first plays, last 12 months. History tab: when I last played each game (this month, earlier this year, then each past year) |
| Person | A buyer, trader or seller (click any name): what you could offer them, and what of theirs you want |
| Discover | Recommendations based on the games I rate highest |
| Game | Everything about one game: facts, every offer by source, traders, plays |

Every filter is in the URL, so any view can be bookmarked.

## GitHub Actions

| Workflow | When | What |
|---|---|---|
| Collection | every 3 hours | BGG collection and plays, covers for new games |
| Stock | 4× a day | Want to Buy at every store, then a re-check of only what failed |
| Buyers' lists | 4× a day, between Collection runs | each buyer's lists for their page: up to 30 minutes a run, each person is read weekly, those who want the most of your listings first |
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
3. Settings → Secrets and variables → Actions: `BGG_API_TOKEN`, `BGG_PASSWORD`, `ICLOUD_EMAIL`, `ICLOUD_APP_PASSWORD`,
   `NOTIFICATION_EMAIL` (the same as the old repo).

   `BGG_API_TOKEN` is the XML API token, from [your BGG application](https://boardgamegeek.com/applications).
   The collection, plays, buyers' lists, last seen and game details use it. BGG's terms ask public sites
   that use the API to show the "Powered by BGG" logo, linked to BGG: it's in the footer, keep it there.

   `BGG_PASSWORD` is **not** the BGG password: it is the value of the `bggpassword` cookie BGG sets when
   you log in (browser developer tools → Application → Cookies → boardgamegeek.com). Only page 2 onwards of
   a game's traders and buyers needs it; when it expires, those lists stop at the first 50 people
   and Traders emails "BGG login expired, update BGG_PASSWORD" with these steps.
4. Actions → Deploy → Run workflow, for the first publish.
5. Turn off the old repo's workflows, so the stores aren't checked twice.
