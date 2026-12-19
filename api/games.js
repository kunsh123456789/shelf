// GET  /api/games  -> every game uploaded through the website
// POST /api/games  -> { op: 'begin' | 'publish' | 'verify' | 'delete', ... }
import { put, get, list, del } from '@vercel/blob';
import {
  ACCESS, MAX_GAME_BYTES, json, hasStore, sha256, makeTicket, ticketOk, passcodeOk, keyOk,
  newEditKey, slugify, cleanSettings, publicView, metaPath,
} from '../lib/shelf.js';

async function readMeta(id) {
  if (!/^[a-z0-9-]{3,64}$/.test(String(id))) return null;
  const r = await get(metaPath(id), { access: ACCESS }).catch(() => null);
  if (!r || !r.stream) return null;
  return new Response(r.stream).json().catch(() => null);
}

async function listAll(prefix) {
  const out = [];
  let cursor;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    out.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}

async function allGames() {
  const metas = await listAll('meta/');
  const games = await Promise.all(metas.map(async b => {
    const r = await get(b.pathname, { access: ACCESS }).catch(() => null);
    if (!r || !r.stream) return null;
    return new Response(r.stream).json().catch(() => null);
  }));
  return games.filter(Boolean).map(publicView)
    .sort((a, b) => (b.added || '').localeCompare(a.added || '') || a.title.localeCompare(b.title));
}

const today = () => new Date().toISOString().slice(0, 10);
const cleanPath = p => typeof p === 'string' && p.length < 300 && !p.split('/').some(s => s === '..' || s === '' || s === '.') && !p.startsWith('/') ? p : null;

export async function GET() {
  const base = { uploads: hasStore(), passcode: Boolean(process.env.SHELF_PASSCODE) };
  if (!hasStore()) return json({ ...base, games: [] });
  try {
    return json({ ...base, games: await allGames() }, 200, { 'cache-control': 'public, max-age=0, s-maxage=5, stale-while-revalidate=30' });
  } catch (e) {
    return json({ ...base, games: [], error: 'Could not read the shelf storage.' }, 500);
  }
}

export async function POST(request) {
  if (!hasStore()) return json({ error: 'Uploads are not switched on yet: this shelf has no Blob store connected.' }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const op = body?.op;

  try {
    if (op === 'begin') {
      // New game: needs the shelf passcode (if one is set). Existing game: needs its edit code.
      if (body.id) {
        const meta = await readMeta(body.id);
        if (!meta) return json({ error: 'That game is not on the shelf.' }, 404);
        if (!keyOk(meta, body.key)) return json({ error: 'That edit code is not right for this game.' }, 403);
        const ver = `v${Date.now()}`;
        return json({ id: meta.id, ver, ticket: makeTicket(meta.id, ver) });
      }
      if (!passcodeOk(body.passcode)) return json({ error: 'Wrong shelf passcode. Ask Kunsh for it.' }, 403);
      const id = slugify(body.title);
      const ver = `v${Date.now()}`;
      return json({ id, ver, ticket: makeTicket(id, ver) });
    }

    if (op === 'verify') {
      const meta = await readMeta(body.id);
      if (!meta) return json({ error: 'That game is not on the shelf.' }, 404);
      if (!keyOk(meta, body.key)) return json({ error: 'That edit code is not right for this game.' }, 403);
      return json({ ok: true, game: publicView(meta) });
    }

    if (op === 'delete') {
      const meta = await readMeta(body.id);
      if (!meta) return json({ error: 'That game is not on the shelf.' }, 404);
      if (!keyOk(meta, body.key)) return json({ error: 'That edit code is not right for this game.' }, 403);
      const blobs = await listAll(`g/${meta.id}/`);
      if (blobs.length) await del(blobs.map(b => b.url));
      await del(metaPath(meta.id));
      return json({ ok: true });
    }

    if (op === 'publish') {
      const { id, ver, ticket } = body;
      if (!ticketOk(id, ver, ticket)) return json({ error: 'Your upload took too long or was not allowed. Please try again.' }, 403);
      const old = await readMeta(id);
      const s = cleanSettings(body.settings);
      if (!s.title) return json({ error: 'Give your game a title.' }, 400);
      if (!s.author) return json({ error: 'Put your name in "Made by".' }, 400);

      const uploaded = await listAll(`g/${id}/${ver}/`);
      const total = uploaded.reduce((n, b) => n + b.size, 0);
      if (total > MAX_GAME_BYTES) return json({ error: 'That game is too big for the shelf (150 MB max).' }, 413);
      const have = new Set(uploaded.map(b => b.pathname.slice(`g/${id}/${ver}/`.length)));

      // Where the game is played
      let play, external = false, gamePrefix = old?.gamePrefix || null;
      const g = body.game || {};
      if (g.type === 'upload') {
        const entry = cleanPath(g.entry);
        if (!entry || !have.has(entry)) return json({ error: 'The game\'s start page did not upload. Try again.' }, 400);
        play = `/u/g/${id}/${ver}/${entry.split('/').map(encodeURIComponent).join('/')}`;
        gamePrefix = `g/${id}/${ver}/`;
      } else if (g.type === 'link') {
        let u;
        try { u = new URL(String(g.url)); } catch { /* fallthrough */ }
        if (!u || u.protocol !== 'https:') return json({ error: 'The game link must start with https://' }, 400);
        play = u.href; external = true; gamePrefix = null;
        // claude.ai refuses to be shown inside other sites, so its links always open in a new tab.
        if (/(^|\.)(claude\.ai|claude\.site)$/.test(u.hostname)) s.open = 'tab';
      } else if (g.type === 'keep' && old) {
        play = old.play; external = old.external;
      } else {
        return json({ error: 'Add your game: upload its files or paste a link.' }, 400);
      }

      // Cover picture
      let cover = null, coverPrefix = null;
      const c = body.cover || {};
      if (c.type === 'upload') {
        if (!have.has('__cover.jpg')) return json({ error: 'The cover picture did not upload. Try again.' }, 400);
        cover = `/u/g/${id}/${ver}/__cover.jpg`;
        coverPrefix = `g/${id}/${ver}/`;
      } else if (c.type === 'keep' && old) {
        cover = old.cover || null;
        coverPrefix = old.coverPrefix || null;
      }

      let key = null, keyHash = old?.keyHash;
      if (!old) { key = newEditKey(); keyHash = sha256(key); }

      const meta = {
        id, ...s, play, external, cover,
        source: 'upload',
        added: old?.added || today(),
        addedAt: old ? (old.addedAt ?? null) : Date.now(),
        updated: today(),
        gamePrefix, coverPrefix, keyHash,
      };
      await put(metaPath(id), JSON.stringify(meta), {
        access: ACCESS, contentType: 'application/json', allowOverwrite: true, addRandomSuffix: false, cacheControlMaxAge: 60,
      });

      // Throw away old versions nothing points at any more.
      const keep = [gamePrefix, coverPrefix].filter(Boolean);
      const stale = (await listAll(`g/${id}/`)).filter(b => !keep.some(p => b.pathname.startsWith(p)));
      if (stale.length) await del(stale.map(b => b.url)).catch(() => {});

      return json({ ok: true, key, game: publicView(meta) });
    }
  } catch (e) {
    console.error(e);
    return json({ error: 'Something went wrong on the shelf. Try again in a moment.' }, 500);
  }
  return json({ error: 'Unknown request.' }, 400);
}
