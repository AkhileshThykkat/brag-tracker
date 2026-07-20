import type { Achievement } from "../types";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const STYLE = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; margin: 0; background: #0f1115; color: #e7e9ee; }
@media (prefers-color-scheme: light) { body { background: #f6f7f9; color: #1a1c20; } .card, .bar, .login-box { background: #fff !important; border-color: #e2e5ea !important; } input, select { background: #fff !important; color: #1a1c20 !important; } }
a { color: #6ea8fe; }
.wrap { max-width: 900px; margin: 0 auto; padding: 24px 16px 64px; }
h1 { font-size: 22px; margin: 0; }
.bar { position: sticky; top: 0; background: #171a21; border-bottom: 1px solid #262a33; padding: 12px 16px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; z-index: 5; }
.bar .grow { flex: 1; }
.btn { border: 1px solid #3a4150; background: #222633; color: inherit; padding: 8px 12px; border-radius: 8px; cursor: pointer; font-size: 13px; }
.btn:hover { border-color: #6ea8fe; }
.btn.primary { background: #2b5cff; border-color: #2b5cff; color: #fff; }
input, select { background: #1a1e27; color: #e7e9ee; border: 1px solid #333a47; border-radius: 8px; padding: 8px 10px; font-size: 13px; }
.filters { display: flex; gap: 8px; flex-wrap: wrap; margin: 16px 0; }
.card { background: #171a21; border: 1px solid #262a33; border-radius: 12px; padding: 16px; margin-bottom: 12px; }
.card h2 { font-size: 16px; margin: 0 0 4px; }
.meta { font-size: 12px; opacity: .7; margin-bottom: 8px; }
.tag { display: inline-block; font-size: 11px; padding: 2px 8px; border: 1px solid #3a4150; border-radius: 999px; margin: 2px 4px 2px 0; opacity: .9; }
.field { font-size: 13px; margin: 6px 0; line-height: 1.5; }
.field b { opacity: .6; font-weight: 600; }
.status { font-size: 11px; padding: 2px 8px; border-radius: 999px; }
.status.shipped { background: #103a1e; color: #6ee7a0; }
.status.in-progress { background: #3a2f10; color: #e7c86e; }
.status.prototype { background: #2a2340; color: #b79bff; }
.empty { opacity: .6; text-align: center; padding: 48px 0; }
.login-box { max-width: 340px; margin: 12vh auto; background: #171a21; border: 1px solid #262a33; border-radius: 12px; padding: 24px; }
.login-box h1 { margin-bottom: 16px; }
.login-box input { width: 100%; margin-bottom: 12px; }
.login-box .btn { width: 100%; }
.err { color: #ff8080; font-size: 13px; margin-bottom: 12px; }
dialog { background: #171a21; color: #e7e9ee; border: 1px solid #333a47; border-radius: 12px; max-width: 620px; width: 92%; }
textarea { width: 100%; min-height: 320px; background: #0f1115; color: #e7e9ee; border: 1px solid #333a47; border-radius: 8px; padding: 12px; font: 13px/1.5 ui-monospace, monospace; }
`;

export function loginPage(error?: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Brag Tracker — Login</title><style>${STYLE}</style></head>
<body><form class="login-box" method="POST" action="/login">
  <h1>Brag Tracker</h1>
  ${error ? `<div class="err">${esc(error)}</div>` : ""}
  <input type="email" name="email" placeholder="Email" autocomplete="username" autofocus required>
  <input type="password" name="password" placeholder="Password" autocomplete="current-password" required>
  <button class="btn primary" type="submit">Enter</button>
</form></body></html>`;
}

export function accountPage(opts: { error?: string; ok?: boolean } = {}): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Brag Tracker — Account</title><style>${STYLE}</style></head>
<body>
<div class="bar"><h1>Account</h1><span class="grow"></span><a class="btn" href="/">Back to achievements</a></div>
<div class="wrap">
  <form class="login-box" method="POST" action="/account/password" style="margin-top:24px">
    <h1>Change password</h1>
    ${opts.error ? `<div class="err">${esc(opts.error)}</div>` : ""}
    ${opts.ok ? `<div class="field" style="color:#6ee7a0">Password changed ✓</div>` : ""}
    <input type="password" name="current" placeholder="Current password" autocomplete="current-password" required>
    <input type="password" name="next" placeholder="New password (min 8 chars)" autocomplete="new-password" required>
    <input type="password" name="confirm" placeholder="Confirm new password" autocomplete="new-password" required>
    <button class="btn primary" type="submit">Change password</button>
  </form>
</div></body></html>`;
}

// No valid Cloudflare Access identity — Access likely isn't configured for this path yet.
export function accessNotConfiguredPage(): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Brag Tracker</title><style>${STYLE}</style></head>
<body><div class="login-box" style="text-align:center">
  <h1>Sign in required</h1>
  <div class="field">This dashboard is protected by Cloudflare Access. If you reached this page, Access may not be configured for this route yet.</div>
</div></body></html>`;
}

function card(a: Achievement): string {
  const skills = a.skills.map((s) => `<span class="tag">${esc(s)}</span>`).join("");
  const links = a.links
    .map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label || l.url)}</a>`)
    .join(" · ");
  return `<div class="card" data-project="${esc(a.project)}">
    <h2>${esc(a.title)} <span class="status ${esc(a.status)}">${esc(a.status)}</span></h2>
    <div class="meta">${esc(a.occurred_on)}${a.project ? " · " + esc(a.project) : ""}</div>
    <div class="field">${esc(a.summary)}</div>
    ${a.what_i_did ? `<div class="field"><b>What:</b> ${esc(a.what_i_did)}</div>` : ""}
    ${a.impact ? `<div class="field"><b>Impact:</b> ${esc(a.impact)}</div>` : ""}
    ${a.complexity ? `<div class="field"><b>Why it was hard:</b> ${esc(a.complexity)}</div>` : ""}
    ${skills ? `<div class="field">${skills}</div>` : ""}
    ${links ? `<div class="field"><b>Links:</b> ${links}</div>` : ""}
  </div>`;
}

export function dashboardPage(items: Achievement[]): string {
  const projects = [...new Set(items.map((a) => a.project).filter(Boolean))];
  const body =
    items.length === 0
      ? `<div class="empty">No achievements logged yet. They'll appear here as Claude Code logs them.</div>`
      : items.map(card).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Brag Tracker</title><style>${STYLE}</style></head>
<body>
<div class="bar">
  <h1>Brag Tracker</h1>
  <span class="grow"></span>
  <button class="btn" onclick="doExport('resume')">Copy résumé bullets</button>
  <button class="btn" onclick="doExport('linkedin')">Copy LinkedIn post</button>
  <a class="btn" href="/account">Account</a>
  <a class="btn" href="/logout">Logout</a>
</div>
<div class="wrap">
  <div class="filters">
    <input id="q" placeholder="Filter text…" oninput="applyFilter()">
    <select id="proj" onchange="applyFilter()">
      <option value="">All projects</option>
      ${projects.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("")}
    </select>
    <span class="grow"></span>
    <span id="count" class="meta"></span>
  </div>
  <div id="list">${body}</div>
</div>

<dialog id="exportDlg">
  <h2 id="exportTitle" style="margin-top:0"></h2>
  <textarea id="exportText" readonly></textarea>
  <div style="margin-top:12px; display:flex; gap:8px;">
    <button class="btn primary" onclick="copyText()">Copy to clipboard</button>
    <button class="btn" onclick="document.getElementById('exportDlg').close()">Close</button>
    <span id="copied" class="meta"></span>
  </div>
</dialog>

<script>
function applyFilter() {
  const q = document.getElementById('q').value.toLowerCase();
  const proj = document.getElementById('proj').value;
  let shown = 0;
  document.querySelectorAll('#list .card').forEach(c => {
    const matchText = c.textContent.toLowerCase().includes(q);
    const matchProj = !proj || c.dataset.project === proj;
    const show = matchText && matchProj;
    c.style.display = show ? '' : 'none';
    if (show) shown++;
  });
  document.getElementById('count').textContent = shown + ' shown';
}
async function doExport(format) {
  const res = await fetch('/api/export?format=' + format);
  const txt = await res.text();
  document.getElementById('exportTitle').textContent = format === 'linkedin' ? 'LinkedIn post' : 'Résumé bullets';
  document.getElementById('exportText').value = txt;
  document.getElementById('copied').textContent = '';
  document.getElementById('exportDlg').showModal();
}
async function copyText() {
  await navigator.clipboard.writeText(document.getElementById('exportText').value);
  document.getElementById('copied').textContent = 'Copied ✓';
}
applyFilter();
</script>
</body></html>`;
}
