# me

The books, films, TV, games and comics I have opinions about: <https://manel27.github.io/me/>

A static [Astro](https://astro.build) site. There is no server, database or login.

## How it fits together

| Where          | What                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------- |
| `main` branch  | The code. Changes go through a pull request.                                                |
| `data` branch  | One JSON file per entry: the source's id, the title and my own words. Also `worlds.json`.   |
| GitHub Actions | Fetches creators, years and cover links from the sources, builds the site and publishes it. |

Everything in both branches is public for good, including old versions of reviews.

## Add or change an entry

- **PC:** `npm run me`
- **Phone:** open an issue with the "Add an item" or "Update an item" form. The bot replies with the
  matches; answer with a number, or with a link to the right page. It only listens to the owner of the repository.

Finishing something that isn't in progress logs a repeat, for example this year's viewing of a Christmas film.

## Worlds on the Stats page

`worlds.json` on the `data` branch lists the worlds I compare across media. An entry belongs to one when its
title has any of the `titles`, as whole words. `not` takes page addresses that match but don't belong:

```json
{ "name": "Homer", "titles": ["The Odyssey", "Circe"], "not": ["some-other-circe"] }
```

## Try it with invented entries

```bash
npm ci
npm run dev
```

## Set up

1. Settings → Pages → Source: **GitHub Actions**.
2. Check the `data` branch out into `data/` (ignored by `main`): `git worktree add data data`
3. Add the keys below as Actions secrets, and to `~/me-library.env` (`chmod 600`) for the PC script.

### Keys

| Name                                   | From                                                      |
| -------------------------------------- | --------------------------------------------------------- |
| `TMDB_TOKEN`                           | themoviedb.org → Settings → API → "API Read Access Token" |
| `IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET` | dev.twitch.tv → Applications (client type: Confidential)  |
| `COMICVINE_KEY`                        | comicvine.gamespot.com/api                                |

Open Library needs no key. You only need the keys for the types you use.

## Good to know

- `settings.ts` has one switch that turns all comic covers off.
- The site rebuilds every Monday to keep details fresh. GitHub switches that off after 60 days without
  activity in the repository, and sends an email first. Turn it back on under Actions → Deploy.
- If a source is down, details up to 150 days old are reused. Without any, the build fails and the site
  online stays as it is.
- Moving to a custom domain: change `site` and `base` in `astro.config.ts`, and `SITE_URL` in
  `.github/workflows/entry.yml`.
- All projects on `manel27.github.io` share browser storage. Keep the content security policy in
  `src/layouts/Page.astro` strict, add no outside scripts, and start storage keys with `me-library-`.
- The site must stay non-commercial: no ads.

## Checks

`npm run check`, `npm test`, `npm run format:check`, then `npm run build:sample && npm run e2e`.
After changing a menu or label in `lib/form.ts`: `node scripts/forms.ts`.
