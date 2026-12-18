// Hands the browser a short-lived token to upload one file straight into the Blob store.
// Only paths inside g/<id>/<ver>/ that match a valid ticket from /api/games are allowed.
import { handleUpload } from '@vercel/blob/client';
import { json, hasStore, ticketOk, MAX_FILE_BYTES } from '../lib/shelf.js';

export async function POST(request) {
  if (!hasStore()) return json({ error: 'Uploads are not switched on yet.' }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        let p = {};
        try { p = JSON.parse(clientPayload || '{}'); } catch { /* checked below */ }
        if (!ticketOk(p.id, p.ver, p.ticket)) throw new Error('Upload not allowed. Start again.');
        const prefix = `g/${p.id}/${p.ver}/`;
        const rest = pathname.slice(prefix.length);
        if (!pathname.startsWith(prefix) || !rest || rest.split('/').some(s => !s || s === '.' || s === '..')) {
          throw new Error('Upload path not allowed.');
        }
        return {
          maximumSizeInBytes: MAX_FILE_BYTES,
          addRandomSuffix: false,
          allowOverwrite: true,
          cacheControlMaxAge: 31536000,
        };
      },
    });
    return json(result);
  } catch (e) {
    return json({ error: e.message || 'Upload failed.' }, 400);
  }
}
