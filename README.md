# The Shelf

One shelf for all the browser games made by Kunsh and friends. Each game sits on the shelf as a box; click one to see what it is and play it.

## Pages
| Page | What it does |
|---|---|
| `/` | The shelf. **Makers** chips at the top (one per person with a game on the shelf) and **Tags** chips filter it; there's a search box too. |
| `/add.html` | Put a game on the shelf from the browser: upload a folder / .zip / .html file, paste a Claude artifact's code (HTML or React; `artifact.js` wraps React ones so they run) or paste a link (claude.ai links open in a new tab, since claude.ai can't be framed), then pick a cover (make one, or upload a picture and crop it), tags, controls, colour, icon, 18+ flag, how Play opens and the screen shape. |
| `/add.html?edit=<id>` | Change or remove an uploaded game with its edit code. |
| `/play.html?g=<id>` | Plays a game inside the shelf, with a back button and fullscreen. |

## Where games come from
1. **Uploaded on the site** (easiest for friends). Files go to a private Vercel Blob store and are served from `/u/...`. Whoever uploads gets an **edit code** to change or remove it later.
2. **In this repo** under `games/<slug>/` with a `shelf.json` (Kunsh's own games live here). `scripts/build-shelf.mjs` turns them into `games.json` on every deploy. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Games in the repo
| Game | Maker | Folder |
|---|---|---|
| Kill the Gaddis | Kunsh | `games/kill-the-gaddis/` |
| Apademia | Kunsh | `games/apademia/` (built from the `kunsh123456789` repo with `vite build --base=./`) |

## Vercel setup
- `vercel.json` sets the build (`node scripts/build-shelf.mjs`) and routes `/u/*` to `api/file.js`.
- Connect a **private Blob store** to the project (Storage → Blob). That adds `BLOB_READ_WRITE_TOKEN`, which switches uploads on.
- Optional environment variables:
  - `SHELF_PASSCODE`: friends must type this to add a new game (stops strangers uploading).
  - `SHELF_ADMIN_KEY`: works as the edit code for every uploaded game (capital letters ignored), so it can fix or remove anything. On the live shelf it is set to the same word as the passcode.

## Run it locally
```
npm install
node scripts/build-shelf.mjs
npx vercel dev
```
(`python3 -m http.server` also works for the shelf and repo games; uploads need `vercel dev` with the Blob token.)

`vendor/shelf-vendor.js` is a browser bundle of `@vercel/blob/client` and `fflate`; rebuild it with `npm run vendor`.
