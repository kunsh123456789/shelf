// Shared by the shelf, the add page and the player: loading games and drawing boxes.
window.Shelf = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function hue(str) { let h = 2166136261; for (const c of String(str)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h % 360; }
  const accent = g => g.color || `hsl(${hue(g.id || g.title)} 70% 55%)`;

  function coverHTML(g, big) {
    if (g.cover) return `<img src="${esc(g.cover)}" alt="" loading="lazy">`;
    const long = Math.max(0, ...String(g.title || '').split(/\s+/).map(w => w.length)) > 7;
    return `<div class="gen" style="--a:${accent(g)}">${g.icon ? `<span class="gen-i">${esc(g.icon)}</span>` : ''}<span class="gen-t${big ? ' big' : ''}${long ? ' long' : ''}">${esc(g.title || 'Untitled')}</span>${big ? `<span class="gen-b">${esc(g.author || '')}</span>` : ''}</div>`;
  }

  // The maker's circle in the corner: their first letter, in the same colour as their chip on the shelf.
  const makerHTML = name => { const n = String(name || '').trim(); return n ? `<span class="who" style="--h:${hue(n.toLowerCase())}" aria-hidden="true">${esc(n[0].toUpperCase())}</span>` : ''; };

  function boxHTML(g, attrs = '') {
    return `<button class="box" ${attrs} style="--a:${accent(g)}" aria-label="${esc(g.title)} by ${esc(g.author)}">
      <span class="spine"></span>
      <span class="face">${coverHTML(g)}${g.mature ? '<span class="badge">18+</span>' : ''}${makerHTML(g.author)}</span>
    </button>`;
  }

  const playHref = g => (g.open === 'tab' ? g.play : `/play.html?g=${encodeURIComponent(g.id)}`);

  // Games in the repo (games.json) plus games uploaded through the site (/api/games).
  async function load({ fresh } = {}) {
    const bust = fresh ? `?t=${Date.now()}` : '';
    const [repo, up] = await Promise.all([
      fetch('/games.json', { cache: 'no-store' }).then(r => (r.ok ? r.json() : { games: [] })).catch(() => ({ games: [] })),
      fetch(`/api/games${bust}`).then(r => (r.ok ? r.json() : { games: [], uploads: false })).catch(() => ({ games: [], uploads: false })),
    ]);
    const fromRepo = (repo.games || []).map(g => ({
      ...g, id: g.slug, play: g.url, source: 'repo',
      open: g.external ? 'tab' : (g.open || 'player'), screen: g.screen || 'fill',
    }));
    const fromUploads = (up.games || []).map(g => ({ ...g, source: 'upload' }));
    const games = [...fromRepo, ...fromUploads]
      .sort((a, b) => (b.added || '').localeCompare(a.added || '') || a.title.localeCompare(b.title));
    return { games, uploads: !!up.uploads, passcode: !!up.passcode };
  }

  return { esc, hue, accent, coverHTML, boxHTML, playHref, load };
})();
