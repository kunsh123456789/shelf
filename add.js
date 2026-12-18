import { upload, unzipSync } from '/vendor/shelf-vendor.js';
import { detect, reactPage } from '/artifact.js';

const { boxHTML, playHref, load, esc } = window.Shelf;
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const KEYS = 'shelf-edit-codes';
const savedKeys = () => { try { return JSON.parse(localStorage.getItem(KEYS)) || {}; } catch { return {}; } };
const saveKey = (id, key) => { const k = savedKeys(); k[id] = key; try { localStorage.setItem(KEYS, JSON.stringify(k)); } catch {} };
const forgetKey = id => { const k = savedKeys(); delete k[id]; try { localStorage.setItem(KEYS, JSON.stringify(k)); } catch {} };

const COLORS = ['#ff1a1a', '#ff7a1a', '#f5c400', '#2fbf4a', '#13b5a6', '#3a7bff', '#6b4bff', '#c03aff', '#ff3a9a', '#8a6243', '#5b6470', '#111111'];
const ICONS = ['', '🎮', '👾', '🚀', '⚔️', '🧩', '🏎️', '⚽', '🐸', '🐉', '👻', '💀', '🔫', '🏰', '🌌', '🧠', '📚', '🎵', '❤️', '⭐'];
const MIME = {
  html: 'text/html', htm: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm',
  wasm: 'application/wasm', txt: 'text/plain', xml: 'application/xml', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2',
  glb: 'model/gltf-binary', gltf: 'model/gltf+json', data: 'application/octet-stream', unityweb: 'application/octet-stream',
};
const mimeOf = p => MIME[(p.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
const SKIP = /(^|\/)(\.git|node_modules|__MACOSX)(\/|$)|(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i;
const fmt = n => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// ---------- state ----------
const st = {
  mode: 'new', id: null, key: null, existing: null,
  src: 'files', files: [], // [{path, blob}]
  coverMode: 'auto', coverImg: null, crop: { x: 0, y: 0, s: 1, min: 1 }, coverURL: null,
  color: COLORS[5], icon: '', tags: [], open: 'player', screen: 'fill',
  needPass: false, allTags: [], makers: [],
};

// ---------- small UI helpers ----------
function seg(el, attr, on) {
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.hidden) return;
    $$(`#${el.id} button`).forEach(x => x.classList.toggle('on', x === b));
    on(b.dataset[attr]);
  });
}
const setSeg = (el, attr, v) => $$(`#${el.id} button`).forEach(x => x.classList.toggle('on', x.dataset[attr] === v));

function showSrc(v) {
  st.src = v;
  $$('[data-pane]').forEach(p => (p.hidden = p.dataset.pane !== v));
  preview();
}
function showCover(v) {
  st.coverMode = v;
  $$('[data-cpane]').forEach(p => (p.hidden = p.dataset.cpane !== v));
  if (v === 'image' && !st.coverImg) $('#pickCover').click();
  preview();
}

// ---------- game files ----------
async function readEntry(entry, prefix = '') {
  if (entry.isFile) {
    const f = await new Promise((res, rej) => entry.file(res, rej));
    return [{ path: prefix + f.name, blob: f }];
  }
  const reader = entry.createReader();
  const all = [];
  for (;;) {
    const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
    if (!batch.length) break;
    all.push(...batch);
  }
  const out = [];
  for (const e of all) out.push(...(await readEntry(e, `${prefix}${entry.name}/`)));
  return out;
}

async function takeFiles(list) {
  let files = list.filter(f => f.path && !SKIP.test(f.path));
  // A single .zip: open it here in the browser.
  if (files.length === 1 && /\.zip$/i.test(files[0].path)) {
    const bytes = new Uint8Array(await files[0].blob.arrayBuffer());
    let unz;
    try { unz = unzipSync(bytes); } catch { return fail('That .zip could not be opened.'); }
    files = Object.entries(unz).filter(([p]) => !p.endsWith('/'))
      .map(([p, data]) => ({ path: p, blob: new Blob([data], { type: mimeOf(p) }) }));
  }
  files = files.filter(f => !SKIP.test(f.path));
  // Drop a folder name every file shares ("MyGame/index.html" -> "index.html").
  for (;;) {
    const first = files[0]?.path.split('/')[0];
    if (files.length && files.every(f => f.path.includes('/') && f.path.split('/')[0] === first)) files = files.map(f => ({ ...f, path: f.path.slice(first.length + 1) }));
    else break;
  }
  files = files.map(f => ({ ...f, path: f.path.split('/').map(s => s.replace(/[\\?#%]/g, '_')).join('/') }));
  st.files = files;
  renderFiles();
}

function renderFiles() {
  const box = $('#fileInfo');
  if (!st.files.length) { box.hidden = true; preview(); return; }
  box.hidden = false;
  const total = st.files.reduce((n, f) => n + f.blob.size, 0);
  $('#fiCount').textContent = `${st.files.length} file${st.files.length === 1 ? '' : 's'}`;
  $('#fiSize').textContent = `· ${fmt(total)}`;
  const htmls = st.files.map(f => f.path).filter(p => /\.html?$/i.test(p))
    .sort((a, b) => a.split('/').length - b.split('/').length || (/(^|\/)index\.html?$/i.test(b) - /(^|\/)index\.html?$/i.test(a)) || a.localeCompare(b));
  $('#entry').innerHTML = htmls.length ? htmls.map(p => `<option>${esc(p)}</option>`).join('') : '<option value="">(no .html file found)</option>';
  const warn = [];
  if (!htmls.length) warn.push('There is no .html file. A browser game needs one to start (usually index.html).');
  if (st.files.some(f => /^(src\/main\.(t|j)sx?|package\.json)$/.test(f.path)) && !st.files.some(f => /^dist\/index\.html$/.test(f.path))) {
    warn.push('This looks like source code. If your game uses Vite/React, run the build and upload the "dist" folder instead.');
  }
  if (total > 150 * 1048576) warn.push('This is over 150 MB, which is too big for the shelf.');
  $('#fiWarn').hidden = !warn.length;
  $('#fiWarn').textContent = warn.join(' ');
  if (!$('#title').value && htmls.length) {
    const name = st.files.find(f => f.path === htmls[0]);
    name?.blob.text().then(t => { const m = t.match(/<title>([^<]{1,60})<\/title>/i); if (m && !$('#title').value) { $('#title').value = m[1].trim(); preview(); } });
  }
  preview();
}

// ---------- cover ----------
const CW = 240, CH = 320; // crop window in CSS pixels; exported at 2.5x (600 x 800)

function placeCover() {
  const img = $('#cropImg'), c = st.crop;
  img.style.width = `${st.coverImg.naturalWidth * c.s}px`;
  img.style.transform = `translate(${c.x}px, ${c.y}px)`;
}
function clampCrop() {
  const c = st.crop, w = st.coverImg.naturalWidth * c.s, h = st.coverImg.naturalHeight * c.s;
  c.x = Math.min(0, Math.max(CW - w, c.x));
  c.y = Math.min(0, Math.max(CH - h, c.y));
}
function setZoom(z) {
  const c = st.crop, img = st.coverImg;
  const cx = (CW / 2 - c.x) / c.s, cy = (CH / 2 - c.y) / c.s; // keep the middle in place
  c.s = c.min * z;
  c.x = CW / 2 - cx * c.s; c.y = CH / 2 - cy * c.s;
  clampCrop(); placeCover(); renderCover();
}
function loadCover(file) {
  if (!file || !file.type.startsWith('image/')) return fail('Pick a picture file (PNG, JPG, GIF or WebP).');
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    st.coverImg = img;
    const el = $('#cropImg'); el.src = url; el.hidden = false;
    $('#btnCover').hidden = true; $('#cropCtl').hidden = false;
    const min = Math.max(CW / img.naturalWidth, CH / img.naturalHeight);
    st.crop = { s: min, min, x: (CW - img.naturalWidth * min) / 2, y: (CH - img.naturalHeight * min) / 2 };
    $('#zoom').value = 1;
    placeCover(); renderCover();
    if (st.coverMode !== 'image') { setSeg($('#coverSeg'), 'cover', 'image'); showCover('image'); }
  };
  img.onerror = () => fail('That picture could not be opened.');
  img.src = url;
}
let coverTimer;
function renderCover() {
  clearTimeout(coverTimer);
  coverTimer = setTimeout(() => {
    const cv = document.createElement('canvas');
    cv.width = 600; cv.height = 800;
    const k = 600 / CW, c = st.crop, x = cv.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, 600, 800);
    x.imageSmoothingQuality = 'high';
    x.drawImage(st.coverImg, c.x * k, c.y * k, st.coverImg.naturalWidth * c.s * k, st.coverImg.naturalHeight * c.s * k);
    st.coverURL = cv.toDataURL('image/jpeg', 0.88);
    preview();
  }, 60);
}
function coverDrag() {
  const crop = $('#crop');
  let start = null;
  crop.addEventListener('pointerdown', e => {
    if (!st.coverImg || e.target.closest('button')) return;
    start = { px: e.clientX, py: e.clientY, x: st.crop.x, y: st.crop.y };
    crop.setPointerCapture(e.pointerId); crop.classList.add('dragging');
  });
  crop.addEventListener('pointermove', e => {
    if (!start) return;
    st.crop.x = start.x + e.clientX - start.px; st.crop.y = start.y + e.clientY - start.py;
    clampCrop(); placeCover();
  });
  const end = () => { if (start) { start = null; crop.classList.remove('dragging'); renderCover(); } };
  crop.addEventListener('pointerup', end); crop.addEventListener('pointercancel', end);
  crop.addEventListener('wheel', e => {
    if (!st.coverImg) return; e.preventDefault();
    const z = Math.min(4, Math.max(1, +$('#zoom').value * (e.deltaY < 0 ? 1.06 : 1 / 1.06)));
    $('#zoom').value = z; setZoom(z);
  }, { passive: false });
  crop.addEventListener('keydown', e => {
    if (!st.coverImg) return;
    const d = { ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key];
    if (!d) return; e.preventDefault();
    st.crop.x += d[0]; st.crop.y += d[1]; clampCrop(); placeCover(); renderCover();
  });
}

// ---------- tags ----------
function renderTags() {
  $$('#tagbox .tag').forEach(t => t.remove());
  st.tags.forEach((t, i) => $('#tagIn').insertAdjacentHTML('beforebegin', `<span class="tag">${esc(t)}<button type="button" data-i="${i}" aria-label="Remove ${esc(t)}">×</button></span>`));
  $('#tagIn').hidden = st.tags.length >= 6;
  const sug = st.allTags.filter(t => !st.tags.includes(t)).slice(0, 10);
  $('#tagSuggest').innerHTML = sug.length && st.tags.length < 6 ? `<small>Used on the shelf:</small> ${sug.map(t => `<button type="button" data-t="${esc(t)}">+ ${esc(t)}</button>`).join('')}` : '';
  preview();
}
function addTag(raw) {
  const t = raw.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 20);
  if (t && !st.tags.includes(t) && st.tags.length < 6) st.tags.push(t);
  renderTags();
}

// ---------- preview ----------
function current() {
  return {
    id: st.id || 'preview',
    title: $('#title').value.trim() || 'Your game',
    author: $('#author').value.trim() || 'You',
    tags: st.tags,
    mature: $('#mature').checked,
    color: st.color,
    icon: st.coverMode === 'auto' ? st.icon : (st.existing?.icon || ''),
    cover: st.coverMode === 'image' ? st.coverURL : st.coverMode === 'keep' ? st.existing?.cover : null,
    showTitle: $('#showTitle').checked,
  };
}
function preview() { $('#pvBox').innerHTML = boxHTML(current(), 'type="button" tabindex="-1"'); }

// ---------- submit ----------
function fail(msg) { $('#err').textContent = msg; return false; }
async function api(body) {
  const r = await fetch('/api/games', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `The shelf said no (${r.status}).`);
  return d;
}
function progress(done, total, text) {
  $('#prog').hidden = false;
  $('#progBar').style.width = `${total ? Math.round((done / total) * 100) : 0}%`;
  $('#progText').textContent = text;
}

async function submit(e) {
  e.preventDefault();
  $('#err').textContent = '';
  const title = $('#title').value.trim(), author = $('#author').value.trim();
  let src = st.src, link = '', files = st.files, entry = $('#entry').value;
  if (src === 'code') {
    const code = $('#code').value.trim(), d = detect(code);
    if (!d.kind) return fail('Paste your artifact\'s code (or its link) first.');
    if (d.kind === 'link') { src = 'link'; link = code; }
    else if (d.kind === 'html' || d.kind === 'react') {
      const html = d.kind === 'html' ? code : reactPage(code, title || 'Game');
      files = [{ path: 'index.html', blob: new Blob([html], { type: 'text/html' }) }];
      entry = 'index.html'; src = 'files';
    } else return fail('That doesn\'t look like artifact code. Copy the whole artifact from Claude and paste it again.');
  }
  if (src === 'files' && !files.length) return fail('Add your game first: drop its folder, a .zip or an .html file.');
  if (src === 'files' && !entry) return fail('Your game needs an .html start page.');
  if (src === 'link') {
    link = link || $('#link').value.trim();
    if (!/^https:\/\/\S+\.\S+/.test(link)) return fail('Paste the full link to your game, starting with https://');
  }
  if (!title) return fail('Give your game a title.');
  if (!author) return fail('Put your name in "Made by".');
  if (st.coverMode === 'image' && !st.coverURL) return fail('Choose a cover picture, or switch to "Make one for me".');
  const total = src === 'files' ? files.reduce((n, f) => n + f.blob.size, 0) : 0;
  if (total > 150 * 1048576) return fail('That game is too big for the shelf (150 MB max).');

  const go = $('#go'); go.disabled = true;
  try {
    progress(0, 1, 'Getting a spot on the shelf…');
    const t = await api(st.mode === 'edit'
      ? { op: 'begin', id: st.id, key: st.key }
      : { op: 'begin', title, passcode: $('#passcode').value });
    const base = `g/${t.id}/${t.ver}/`;
    const payload = JSON.stringify({ id: t.id, ver: t.ver, ticket: t.ticket });
    const jobs = [];
    if (src === 'files') files.forEach(f => jobs.push({ path: f.path, blob: f.blob }));
    if (st.coverMode === 'image') jobs.push({ path: '__cover.jpg', blob: await (await fetch(st.coverURL)).blob() });

    const bytes = jobs.reduce((n, j) => n + j.blob.size, 0) || 1;
    const sent = new Map();
    const tick = () => { const d = [...sent.values()].reduce((a, b) => a + b, 0); progress(d, bytes, `Uploading… ${fmt(d)} of ${fmt(bytes)}`); };
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const j = jobs[next++];
        for (let attempt = 0; ; attempt++) {
          try {
            await upload(base + j.path, j.blob, {
              access: 'private', handleUploadUrl: '/api/upload', clientPayload: payload,
              contentType: mimeOf(j.path), multipart: j.blob.size > 8 * 1048576,
              onUploadProgress: p => { sent.set(j.path, p.loaded); tick(); },
            });
            sent.set(j.path, j.blob.size); tick();
            break;
          } catch (err) {
            if (attempt >= 2) throw new Error(`Could not upload ${j.path}: ${err.message}`);
            await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
          }
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, worker));

    progress(1, 1, 'Putting it on the shelf…');
    const r = await api({
      op: 'publish', id: t.id, ver: t.ver, ticket: t.ticket,
      settings: {
        title, author, description: $('#description').value, tags: st.tags, controls: $('#controls').value,
        mature: $('#mature').checked, color: st.color, icon: st.icon, screen: st.screen,
        open: src === 'link' && isClaudeLink(link) ? 'tab' : st.open,
        showTitle: $('#showTitle').checked,
      },
      game: src === 'files' ? { type: 'upload', entry } : src === 'link' ? { type: 'link', url: link } : { type: 'keep' },
      cover: st.coverMode === 'image' ? { type: 'upload' } : st.coverMode === 'keep' ? { type: 'keep' } : { type: 'none' },
    });
    try { localStorage.setItem('shelf-author', author); } catch {}
    if (r.key) saveKey(t.id, r.key);
    $('#builder').hidden = true; $('#done').hidden = false;
    $('#doneTitle').textContent = st.mode === 'edit' ? 'Saved!' : "It's on the shelf!";
    $('#keyBox').hidden = !r.key;
    $('#key').textContent = r.key || '';
    $('#doneShelf').href = `/?fresh=1#${encodeURIComponent(t.id)}`;
    const pl = $('#donePlay'); pl.href = playHref(r.game);
    if (r.game.open === 'tab') pl.target = '_blank';
    scrollTo(0, 0);
  } catch (err) {
    fail(err.message);
  } finally {
    go.disabled = false;
  }
}

async function remove() {
  if (!confirm(`Remove "${st.existing.title}" from the shelf? This can't be undone.`)) return;
  try {
    await api({ op: 'delete', id: st.id, key: st.key });
    forgetKey(st.id);
    location.href = '/?fresh=1';
  } catch (err) { fail(err.message); }
}

// ---------- edit mode ----------
function fillFrom(g) {
  st.existing = g;
  $('#h1').textContent = `Edit ${g.title}`;
  document.title = `Edit ${g.title} · The Shelf`;
  $('#go').textContent = 'Save changes';
  $('#del').hidden = false;
  $('#title').value = g.title; $('#author').value = g.author;
  $('#description').value = g.description || ''; $('#controls').value = g.controls || '';
  $('#mature').checked = !!g.mature; $('#showTitle').checked = g.showTitle !== false;
  st.tags = [...(g.tags || [])];
  st.color = g.color || st.color; st.icon = g.icon || '';
  st.open = g.open || 'player'; st.screen = g.screen || 'fill';
  setSeg($('#openSeg'), 'v', st.open); setSeg($('#screenSeg'), 'v', st.screen);
  $('#srcSeg [data-src="keep"]').hidden = false; setSeg($('#srcSeg'), 'src', 'keep'); showSrc('keep');
  if (g.external) $('#link').value = g.play;
  if (g.cover) { $('#coverSeg [data-cover="keep"]').hidden = false; setSeg($('#coverSeg'), 'cover', 'keep'); showCover('keep'); }
  drawPickers(); renderTags(); updateCount();
}

function drawPickers() {
  $('#swatches').innerHTML = COLORS.map(c => `<button type="button" data-c="${c}" style="--c:${c}" class="${c === st.color ? 'on' : ''}" aria-label="Colour ${c}"></button>`).join('')
    + `<label class="custom ${COLORS.includes(st.color) ? '' : 'on'}" title="Pick any colour"><input type="color" id="colorIn" value="${st.color}"><span>+</span></label>`;
  $('#icons').innerHTML = ICONS.map(i => `<button type="button" data-icon="${i}" class="${i === st.icon ? 'on' : ''}">${i || '<small>none</small>'}</button>`).join('');
}
const updateCount = () => { $('#descCount').textContent = `${$('#description').value.length} / 300`; };

// ---------- Claude artifacts ----------
// claude.ai won't let other sites show its pages in a frame, so a claude.ai link always opens in a new tab.
function isClaudeLink(u) { try { return /(^|\.)(claude\.ai|claude\.site)$/.test(new URL(u).hostname); } catch { return false; } }
function codeChanged() {
  const code = $('#code').value, d = detect(code);
  const label = { html: '· HTML artifact, plays on the shelf', react: '· React artifact, plays on the shelf', link: isClaudeLink(code.trim()) ? '· claude.ai link, opens on claude.ai in a new tab' : '· a link, opens in a new tab', unknown: '· not sure what this is' }[d.kind] || '';
  $('#codeKind').textContent = label;
  const warn = [...(d.warn || [])];
  if (d.kind === 'link' && isClaudeLink(code.trim())) warn.unshift('Tip: claude.ai links can\'t play inside the shelf, only open on claude.ai. To play it right on the shelf, paste the artifact\'s code instead of its link.');
  $('#codeWarn').hidden = !warn.length; $('#codeWarn').textContent = warn.join(' ');
  if (!$('#title').value && d.kind === 'html') { const m = code.match(/<title>([^<]{1,60})<\/title>/i); if (m) { $('#title').value = m[1].trim(); preview(); } }
}
function linkChanged() {
  const claude = isClaudeLink($('#link').value.trim());
  $('#linkNote').hidden = !claude;
}

// ---------- start ----------
async function start() {
  drawPickers();
  seg($('#srcSeg'), 'src', showSrc);
  $('#code').addEventListener('input', codeChanged);
  $('#link').addEventListener('input', linkChanged);
  seg($('#coverSeg'), 'cover', showCover);
  seg($('#openSeg'), 'v', v => { st.open = v; $('#screenField').hidden = v === 'tab'; });
  seg($('#screenSeg'), 'v', v => { st.screen = v; });

  $('#swatches').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.color = b.dataset.c; drawPickers(); preview(); });
  $('#swatches').addEventListener('input', e => { if (e.target.id === 'colorIn') { st.color = e.target.value; $$('#swatches button').forEach(b => b.classList.remove('on')); e.target.parentElement.classList.add('on'); preview(); } });
  $('#icons').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.icon = b.dataset.icon; drawPickers(); preview(); });

  // Game files: buttons, file pickers and drag & drop
  $('#btnFolder').onclick = e => { e.preventDefault(); $('#pickFolder').click(); };
  $('#btnFile').onclick = e => { e.preventDefault(); $('#pickFiles').click(); };
  $('#pickFolder').onchange = e => takeFiles([...e.target.files].map(f => ({ path: f.webkitRelativePath || f.name, blob: f })));
  $('#pickFiles').onchange = e => takeFiles([...e.target.files].map(f => ({ path: f.name, blob: f })));
  $('#fiClear').onclick = () => { st.files = []; $('#pickFolder').value = ''; $('#pickFiles').value = ''; renderFiles(); };
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('over')));
  drop.addEventListener('drop', async e => {
    e.preventDefault();
    const entries = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
    if (entries.length) {
      const out = [];
      for (const en of entries) out.push(...(await readEntry(en)));
      takeFiles(out);
    } else takeFiles([...e.dataTransfer.files].map(f => ({ path: f.name, blob: f })));
  });

  // Cover
  coverDrag();
  $('#btnCover').onclick = () => $('#pickCover').click();
  $('#btnCover2').onclick = () => $('#pickCover').click();
  $('#pickCover').onchange = e => loadCover(e.target.files[0]);
  $('#zoom').oninput = e => setZoom(+e.target.value);
  $('#crop').addEventListener('dragover', e => e.preventDefault());
  $('#crop').addEventListener('drop', e => { e.preventDefault(); loadCover(e.dataTransfer.files[0]); });
  $('#showTitle').onchange = preview;

  // Text fields
  ['#title', '#author', '#mature'].forEach(s => $(s).addEventListener('input', preview));
  $('#description').addEventListener('input', updateCount);
  $('#tagIn').addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(e.target.value); e.target.value = ''; }
    if (e.key === 'Backspace' && !e.target.value && st.tags.length) { st.tags.pop(); renderTags(); }
  });
  $('#tagIn').addEventListener('blur', e => { if (e.target.value) { addTag(e.target.value); e.target.value = ''; } });
  $('#tagbox').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) { st.tags.splice(+b.dataset.i, 1); renderTags(); } else $('#tagIn').focus(); });
  $('#tagSuggest').addEventListener('click', e => { const b = e.target.closest('button'); if (b) addTag(b.dataset.t); });

  $('#form').addEventListener('submit', submit);
  $('#del').onclick = remove;

  try { $('#author').value = localStorage.getItem('shelf-author') || ''; } catch {}

  const data = await load({ fresh: true });
  st.allTags = [...new Set(data.games.flatMap(g => g.tags.map(t => t.toLowerCase())))];
  st.makers = [...new Set(data.games.map(g => g.author.trim()))];
  $('#makerList').innerHTML = st.makers.map(m => `<option value="${esc(m)}">`).join('');
  $('#tagList').innerHTML = st.allTags.map(t => `<option value="${esc(t)}">`).join('');
  if (!data.uploads) { $('#offline').hidden = false; }
  st.needPass = data.passcode;

  const editId = new URLSearchParams(location.search).get('edit');
  if (editId) {
    const g = data.games.find(x => x.id === editId && x.source === 'upload');
    if (!g) { $('#offline').hidden = false; $('#offline').textContent = 'That game is not on the shelf (or it lives in the GitHub repo, so it is edited there).'; return; }
    st.mode = 'edit'; st.id = g.id;
    const tryKey = async key => {
      const r = await api({ op: 'verify', id: g.id, key });
      st.key = key; saveKey(g.id, key);
      $('#unlock').hidden = true; $('#builder').hidden = false;
      fillFrom(r.game);
    };
    $('#uTitle').textContent = g.title;
    const k = savedKeys()[g.id];
    if (k) { try { await tryKey(k); return; } catch { forgetKey(g.id); } }
    $('#unlock').hidden = false;
    $('#unlockForm').onsubmit = async e => {
      e.preventDefault(); $('#uErr').textContent = '';
      try { await tryKey($('#uKey').value.trim().toUpperCase()); } catch (err) { $('#uErr').textContent = err.message; }
    };
    return;
  }
  $('#passField').hidden = !st.needPass;
  $('#builder').hidden = false;
  renderTags(); preview();
}

start();
