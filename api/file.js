// Serves uploaded game files from the private Blob store at /u/g/<id>/<ver>/<path>.
// Each upload goes into a fresh <ver> folder, so a file never changes and can be cached for good.
import { get } from '@vercel/blob';
import { ACCESS, hasStore } from '../lib/shelf.js';

export async function GET(request) {
  const url = new URL(request.url);
  const p = url.searchParams.get('p') || '';
  const parts = p.split('/');
  if (!hasStore() || parts[0] !== 'g' || parts.length < 4 || parts.some(s => !s || s === '.' || s === '..')) {
    return new Response('Not found', { status: 404 });
  }
  const r = await get(p, { access: ACCESS }).catch(() => null);
  if (!r || !r.stream) return new Response('Not found', { status: 404 });
  return new Response(r.stream, {
    headers: {
      'content-type': r.blob.contentType || 'application/octet-stream',
      'cache-control': 'public, max-age=31536000, immutable',
      'cdn-cache-control': 'public, max-age=31536000, immutable',
      'access-control-allow-origin': '*',
      'x-content-type-options': 'nosniff',
    },
  });
}
