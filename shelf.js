(() => {
  const { esc, hue, accent, coverHTML, boxHTML, playHref, load } = window.Shelf;
  const $ = s => document.querySelector(s);
  const shelfEl = $('#shelf'), tagsEl = $('#tags'), makersEl = $('#makers'), q = $('#q'), dlg = $('#detail');
  let games = [], activeTag = null, activeMaker = null;
  const PER_ROW = () => Math.max(2, Math.floor((shelfEl.clientWidth - 40) / 190));
  const low = s => String(s || '').trim().toLowerCase();

  function matches(g) {
    if (activeMaker && low(g.author) !== activeMaker) return false;
    if (activeTag && !g.tags.some(t => low(t) === activeTag)) return false;
    const s = low(q.value);
    if (!s) return true;
    return [g.title, g.author, g.description, ...g.tags].join(' ').toLowerCase().includes(s);
  }

  function render() {
    const list = games.map((g, i) => [g, i]).filter(([g]) => matches(g));
    $('#count').textContent = `${list.length} of ${games.length} game${games.length === 1 ? '' : 's'} on the shelf`;
    if (!list.length) {
      shelfEl.innerHTML = games.length
        ? '<p class="empty">Nothing on the shelf matches that.</p>'
        : '<p class="empty">The shelf is empty. Be the first to <a href="/add.html">add a game</a>.</p>';
      return;
    }
    const n = PER_ROW(), rows = [];
    for (let k = 0; k < list.length; k += n) rows.push(list.slice(k, k + n));
    while (rows.length < 2) rows.push([]);
    shelfEl.innerHTML = rows.map(r => `<div class="row"><div class="items">${r.map(([g, i]) => boxHTML(g, `data-i="${i}"`)).join('')}</div><div class="plank"></div></div>`).join('');
  }

  function chip(value, label, on, extra = '') {
    return `<button data-v="${esc(value)}" class="${on ? 'on' : ''}"${extra}>${label}</button>`;
  }

  function renderFilters() {
    // Makers: one chip per person who has a game on the shelf.
    const makers = {};
    games.forEach(g => { const k = low(g.author); if (!k) return; (makers[k] ||= { name: g.author.trim(), n: 0 }).n++; });
    const mk = Object.entries(makers).sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]));
    makersEl.innerHTML = chip('', 'Everyone', !activeMaker) + mk.map(([k, m]) =>
      chip(k, `<i class="dot" style="--h:${hue(k)}">${esc(m.name[0].toUpperCase())}</i>${esc(m.name)} <small>${m.n}</small>`, activeMaker === k)).join('');

    const counts = {};
    games.filter(g => !activeMaker || low(g.author) === activeMaker)
      .forEach(g => g.tags.forEach(t => { const k = low(t); counts[k] = (counts[k] || 0) + 1; }));
    if (activeTag && !counts[activeTag]) activeTag = null;
    const tags = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
    tagsEl.innerHTML = chip('', 'All', !activeTag) + tags.map(t => chip(t, esc(t), activeTag === t)).join('');
  }

  function open(g) {
    $('#dCover').innerHTML = coverHTML(g, true);
    $('#dCover').style.setProperty('--a', accent(g));
    $('#dTitle').textContent = g.title;
    $('#dBy').textContent = `Made by ${g.author}`;
    $('#dDesc').textContent = g.description || '';
    const meta = [];
    if (g.controls) meta.push(['Controls', g.controls]);
    if (g.tags.length) meta.push(['Tags', g.tags.join(', ')]);
    if (g.added) meta.push(['Added', g.added]);
    if (g.external) { try { meta.push(['Hosted', new URL(g.play).host]); } catch {} }
    $('#dMeta').innerHTML = meta.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
    $('#dMature').hidden = !g.mature;
    const play = $('#dPlay');
    play.href = playHref(g);
    play.textContent = g.open === 'tab' ? (g.external ? 'Play (opens their site)' : 'Play (new tab)') : 'Play';
    if (g.open === 'tab') { play.target = '_blank'; play.rel = 'noopener'; } else { play.removeAttribute('target'); play.removeAttribute('rel'); }
    const edit = $('#dEdit');
    edit.hidden = g.source !== 'upload';
    edit.href = `/add.html?edit=${encodeURIComponent(g.id)}`;
    history.replaceState(null, '', `#${g.id}`);
    dlg.showModal();
  }

  shelfEl.addEventListener('click', e => { const b = e.target.closest('.box'); if (b) open(games[+b.dataset.i]); });
  makersEl.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; activeMaker = b.dataset.v || null; renderFilters(); render(); });
  tagsEl.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; activeTag = b.dataset.v || null; renderFilters(); render(); });
  q.addEventListener('input', render);
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => history.replaceState(null, '', location.pathname + location.search));
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(render, 120); });

  const params = new URLSearchParams(location.search);
  load({ fresh: params.has('fresh') })
    .then(d => {
      games = d.games;
      const m = params.get('maker');
      if (m) activeMaker = low(m);
      renderFilters(); render();
      const hit = games.find(g => g.id === decodeURIComponent(location.hash.slice(1)));
      if (hit) open(hit);
    })
    .catch(() => { shelfEl.innerHTML = '<p class="empty">Could not load the shelf. Try refreshing.</p>'; });
})();
