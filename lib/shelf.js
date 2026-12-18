// Shared helpers for the shelf's API routes (uploaded games live in a private Vercel Blob store).
import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const ACCESS = 'private';
export const TICKET_TTL_MS = 3 * 60 * 60 * 1000; // an upload ticket lasts 3 hours
export const MAX_FILE_BYTES = 60 * 1024 * 1024;   // one file
export const MAX_GAME_BYTES = 150 * 1024 * 1024;  // a whole game

export const hasStore = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const secret = () => process.env.SHELF_SECRET || process.env.BLOB_READ_WRITE_TOKEN || 'dev-secret';

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

export const sha256 = s => createHash('sha256').update(String(s)).digest('hex');

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

// A ticket lets one browser upload files into g/<id>/<ver>/ and then publish that version.
export const makeTicket = (id, ver) => createHmac('sha256', secret()).update(`${id}:${ver}`).digest('hex');
export function ticketOk(id, ver, ticket) {
  if (typeof id !== 'string' || typeof ver !== 'string' || typeof ticket !== 'string') return false;
  if (!/^[a-z0-9-]{3,64}$/.test(id) || !/^v\d{10,16}$/.test(ver)) return false;
  if (Date.now() - Number(ver.slice(1)) > TICKET_TTL_MS) return false;
  return safeEqual(makeTicket(id, ver), ticket);
}

export function passcodeOk(code) {
  const need = process.env.SHELF_PASSCODE;
  if (!need) return true;
  return typeof code === 'string' && safeEqual(code.trim().toLowerCase(), need.trim().toLowerCase());
}

// The admin key works as the edit code for every uploaded game. Capital letters don't matter.
export function isAdmin(key) {
  const admin = process.env.SHELF_ADMIN_KEY;
  return Boolean(admin) && typeof key === 'string' && safeEqual(key.trim().toLowerCase(), admin.trim().toLowerCase());
}

export function keyOk(meta, key) {
  if (isAdmin(key)) return true;
  return Boolean(meta?.keyHash) && typeof key === 'string' && safeEqual(sha256(key.trim().toUpperCase()), meta.keyHash);
}

export function newEditKey() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = randomBytes(12);
  let s = '';
  for (let i = 0; i < 12; i++) s += abc[b[i] % abc.length];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

export function slugify(title) {
  const base = String(title || 'game').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'game';
  return `${base}-${randomBytes(3).toString('hex')}`;
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Cleans the settings a browser sends; everything here ends up public.
export function cleanSettings(m = {}) {
  const tags = (Array.isArray(m.tags) ? m.tags : [])
    .map(t => text(t, 20).toLowerCase()).filter(Boolean)
    .filter((t, i, a) => a.indexOf(t) === i).slice(0, 6);
  const color = /^#[0-9a-fA-F]{6}$/.test(m.color || '') ? m.color : null;
  const screen = ['fill', '16:9', '4:3', '9:16'].includes(m.screen) ? m.screen : 'fill';
  const open = m.open === 'tab' ? 'tab' : 'player';
  const icon = text(m.icon, 8) || null;
  return {
    title: text(m.title, 60),
    author: text(m.author, 40),
    description: text(m.description, 300),
    tags,
    controls: text(m.controls, 60) || null,
    mature: m.mature === true,
    color,
    icon,
    screen,
    open,
    showTitle: m.showTitle !== false,
  };
}

// What the shelf page is allowed to see.
export function publicView(meta) {
  const { keyHash, files, ...rest } = meta;
  return rest;
}

export const metaPath = id => `meta/${id}.json`;
