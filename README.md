# Joel's Recommendation Corner (JRC)

Movies, shows and webtoons I recommend. Friends browse view-only; I log in to add, rate, track and remove titles.

**Stack:** Next.js 16 (App Router) · Neon Postgres · deployed on Vercel from GitHub.

## Where the data comes from

| Tab | Kind | Details from | Official rating from |
| --- | --- | --- | --- |
| Movies | Live-Action (non-Asian) | TMDB | IMDb via OMDb |
| Movies | Live-Action (Asian) | TMDB | MyDramaList (Kuryana), falls back to TMDB |
| Movies | Animated | MyAnimeList (Jikan) for Japanese; TMDB for the rest | MAL / IMDb |
| Shows | Series | TMDB | IMDb via OMDb |
| Shows | Drama (Asian live-action) | TMDB | MyDramaList (Kuryana), falls back to TMDB |
| Shows | Anime | MyAnimeList (Jikan) | MAL |
| Webtoons | Manga / Manhwa / Manhua | AniList (+ MangaUpdates for the latest chapter of ongoing series) | AniList |

All ratings are converted to x / 5. Kind is worked out automatically (country of origin, animation genre, AniList's `countryOfOrigin`).

## One-time setup

1. **Create the GitHub repo** and push this folder:
   ```bash
   git init && git add -A && git commit -m "JRC: first version"
   git branch -M main
   git remote add origin https://github.com/JackFrostDJ/jrc.git
   git push -u origin main
   ```
2. **Import it on Vercel** (vercel.com → Add New → Project → pick the repo). Framework is detected as Next.js; no build settings to change.
3. **Add the database:** in the Vercel project → Storage → Create → **Neon** (free plan). Connect it to the project; this adds `DATABASE_URL` for you.
4. **Create the table** (once), from this folder on your computer:
   ```bash
   npm install
   vercel env pull .env.local          # or copy DATABASE_URL into .env.local by hand
   node --env-file=.env.local scripts/migrate.mjs
   ```
5. **Make your owner password hash:**
   ```bash
   npm run hash-password
   ```
   Copy the `OWNER_PASSWORD_HASH_B64=…` line it prints.
6. **Set the environment variables** in Vercel → Settings → Environment Variables (see `.env.example`):

   | Name | Value |
   | --- | --- |
   | `OWNER_EMAIL` | the email you'll log in with |
   | `OWNER_PASSWORD_HASH_B64` | from step 5 |
   | `AUTH_SECRET` | a long random string: `openssl rand -base64 32` |
   | `CRON_SECRET` | another long random string |
   | `TMDB_READ_TOKEN` | the **API Read Access Token** from themoviedb.org/settings/api |
   | `OMDB_API_KEY` | from omdbapi.com/apikey.aspx (activate it from the email first) |
   | `KURYANA_URL` | optional, see below |

7. **Redeploy** (Deployments → ⋯ → Redeploy) so the variables take effect. Open the site, click **Log in**, then **+ Add title**.

### MyAnimeList (recommended)

Anime details and MAL scores come from MyAnimeList. Without a key, the site uses Jikan (a free unofficial API) — but Jikan often refuses requests from Vercel's servers, and then anime fall back to TMDB data. For reliable MAL data:

1. Log in at myanimelist.net and open **https://myanimelist.net/apiconfig** → **Create ID**.
2. App type **web**; any name/description; App Redirect URL and Homepage URL can both be your site URL (`https://jrc-tracker.vercel.app`).
3. Copy the **Client ID** (not the secret) into Vercel as `MAL_CLIENT_ID`, then redeploy.

Cast (voice actors) still comes from Jikan when it answers, since the official API has no cast.

### MyDramaList ratings (optional)

MDL gives out no new API keys, so MDL ratings come from [Kuryana](https://github.com/tbdsux/kuryana), an open-source MDL scraper. Deploy your own copy with the **Deploy with Vercel** button in its README, then set `KURYANA_URL` to that deployment's URL (no trailing slash). If it's not set, or a lookup fails, Asian titles use the TMDB rating instead, so nothing breaks.

## How things work

- **NEW banner:** shows for 24 hours after you add a title.
- **UPDATED banner:** shows for 24 hours after a sync finds a change in status or episode / season / chapter counts.
- **Auto-sync:** Vercel Cron calls `/api/cron/sync` once a day at about 4 am Melbourne time (17:00 UTC; Hobby plans allow one run a day). Each run spends up to ~4.5 minutes refreshing the titles that were synced longest ago, so a very large list is covered over a few days.
- **Sync all:** the owner button refreshes every title right away (4 at a time, each capped at 25 s) and shows its progress; **Stop** pauses it. Titles synced in the last 45 minutes are skipped, so pressing it again carries on where it stopped.
- **Not started:** your rating is replaced by "Not seen yet / Not watched yet / Not read yet". Friends see that, but they never see where you stopped.
- **Theme:** the dark/light choice is saved in the browser.

## Local development

```bash
cp .env.example .env.local   # fill in the values
npm install
npm run dev                  # http://localhost:3000
```

`npm run typecheck` and `npm run build` should both pass before you push.

## API (owner-only routes need the login cookie)

| Route | What it does |
| --- | --- |
| `GET /api/titles` | the list (friends get progress reduced to seen / not seen) |
| `POST /api/titles` | add `{ items: [{ source, sourceId, rating \| null }] }` |
| `PATCH /api/titles/:id` | `{ myRating?, progress? }` |
| `DELETE /api/titles` | `{ ids: [...] }` |
| `GET /api/search?q=&tabs=` | search TMDB, Jikan and AniList |
| `POST /api/sync` | one batch of "Sync all" |
| `GET /api/cron/sync` | the daily sync (needs `Authorization: Bearer $CRON_SECRET`) |

Data credits: TMDB, OMDb, MyDramaList, MyAnimeList (via Jikan), AniList and MangaUpdates. This product uses the TMDB API but is not endorsed or certified by TMDB.
