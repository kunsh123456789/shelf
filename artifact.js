// Turns code copied from a Claude artifact into a single index.html the shelf can host.
// HTML artifacts are used as they are. React artifacts (JSX/TSX with a default export) are wrapped in a
// page that compiles them in the browser with Babel, loads packages from esm.sh and Tailwind from its CDN.

const REACT = '18.3.1';
const BABEL = 'https://unpkg.com/@babel/standalone@7.26.4/babel.min.js';
const TAILWIND = 'https://cdn.tailwindcss.com';

export function detect(code) {
  const c = String(code || '').trim();
  if (!c) return { kind: null };
  if (/^https?:\/\//i.test(c) && !/\s/.test(c)) return { kind: 'link' };
  if (/^(<!doctype html|<html[\s>])/i.test(c) || (/<(body|script|canvas|div|style)[\s>]/i.test(c) && !/export\s+default|import\s+React|from\s+['"]react['"]/.test(c))) {
    return { kind: 'html' };
  }
  if (/export\s+default|from\s+['"]react['"]|<[A-Z][A-Za-z]*[\s/>]|return\s*\(\s*</.test(c)) {
    const warn = [];
    if (/from\s+['"]@\/components\/ui\//.test(c)) warn.push('This artifact uses shadcn/ui parts (@/components/ui/...), which only exist inside Claude. Ask Claude to rewrite it without them, using plain HTML elements and Tailwind classes.');
    if (/window\.storage\b/.test(c)) warn.push('This artifact uses Claude\'s saved storage (window.storage), which won\'t work on the shelf.');
    if (/window\.claude\b/.test(c)) warn.push('This artifact talks to Claude (window.claude), which won\'t work on the shelf.');
    return { kind: 'react', warn };
  }
  return { kind: 'unknown' };
}

const escAttr = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function reactPage(code, title = 'Game') {
  // Keep the code inert inside a text/plain script; "</script" must not end it early.
  const safe = String(code).replace(/<\/script/gi, '<\\/script');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escAttr(title)}</title>
<script src="${TAILWIND}"></script>
<script src="${BABEL}"></script>
<script type="importmap">
{ "imports": {
  "react": "https://esm.sh/react@${REACT}",
  "react/": "https://esm.sh/react@${REACT}/",
  "react-dom": "https://esm.sh/react-dom@${REACT}",
  "react-dom/": "https://esm.sh/react-dom@${REACT}/"
} }
</script>
<style>
  html, body { margin: 0; min-height: 100%; }
  #shelf-error { display: none; position: fixed; inset: 0; z-index: 99999; padding: 24px; background: #1a0f0f; color: #ffb4a8; font: 14px/1.5 ui-monospace, Menlo, monospace; white-space: pre-wrap; overflow: auto; }
</style>
</head>
<body>
<div id="root"></div>
<pre id="shelf-error"></pre>
<script type="text/plain" id="artifact-source">${safe}</script>
<script type="module">
const showError = (msg) => { const el = document.getElementById('shelf-error'); el.textContent = 'This game could not start:\\n\\n' + msg; el.style.display = 'block'; };
addEventListener('error', e => showError(String(e.message || e.error)));
addEventListener('unhandledrejection', e => showError(String(e.reason && e.reason.stack || e.reason)));
try {
  const source = document.getElementById('artifact-source').textContent.replace(/<\\\\\\/script/gi, '</' + 'script');
  let js = Babel.transform(source, {
    filename: 'artifact.tsx',
    presets: [['react', { runtime: 'automatic' }], ['typescript', { isTSX: true, allExtensions: true }]],
  }).code;
  // Packages other than React come from esm.sh, sharing the page's single copy of React.
  js = js.replace(/(\\bfrom\\s*|\\bimport\\s*\\(\\s*|\\bimport\\s+)(['"])([^'"]+)\\2/g, (m, pre, q, spec) => {
    if (/^(react|react-dom)(\\/|$)/.test(spec) || /^(https?:|\\.|\\/|data:|blob:)/.test(spec)) return m;
    return pre + q + 'https://esm.sh/' + spec + (spec.includes('?') ? '&' : '?') + 'external=react,react-dom' + q;
  });
  const url = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }));
  const mod = await import(url);
  const App = mod.default || Object.values(mod).find(v => typeof v === 'function');
  if (!App) throw new Error('The code has no component to show. It needs "export default function App() { ... }".');
  const [{ createElement }, { createRoot }] = await Promise.all([import('react'), import('react-dom/client')]);
  createRoot(document.getElementById('root')).render(createElement(App));
} catch (e) {
  showError(String(e && e.stack || e));
}
</script>
</body>
</html>
`;
}
