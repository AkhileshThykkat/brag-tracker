import type { Achievement, User } from "../types";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Design language: drawn from the labs site (warm dark, amber, IBM Plex Mono + a humanist
// sans, mono "//" labels) but its own thing: an app shell with a stat strip, a toolbar,
// and a card grid rather than a marketing hero. Theme-aware via prefers-color-scheme.
const STYLE = `
:root {
  --bg:#161310; --panel:#1e1a13; --panel-2:#262017; --line:#38301f;
  --text:#f1ead8; --dim:#a99f86; --amber:#ffb000; --amber-2:#ffc74d;
  --green:#8faa76; --purple:#b79bff; --rust:#d1674f; --shadow:rgba(0,0,0,.55);
  color-scheme:dark;
}
@media (prefers-color-scheme:light){
  :root{
    --bg:#f4efe2; --panel:#fffdf6; --panel-2:#efe8d6; --line:#ddd0af;
    --text:#231e14; --dim:#6d6350; --amber:#b5760a; --amber-2:#8f5c07;
    --green:#55703f; --purple:#6f4fd6; --rust:#a8402a; --shadow:rgba(120,105,70,.16);
    color-scheme:light;
  }
}
*{box-sizing:border-box;margin:0;padding:0}
body{
  background:var(--bg);color:var(--text);
  font-family:'Work Sans',system-ui,-apple-system,sans-serif;line-height:1.55;
  -webkit-font-smoothing:antialiased;min-height:100vh;
}
.mono{font-family:'IBM Plex Mono',ui-monospace,monospace}
a{color:var(--amber);text-decoration:none}
a:hover{text-decoration:underline}
button{font-family:inherit;cursor:pointer}
:focus-visible{outline:2px solid var(--amber);outline-offset:2px}

/* --- app nav --- */
.nav{border-bottom:1px solid var(--line);background:var(--panel)}
.nav .in{max-width:960px;margin:0 auto;padding:14px 20px;display:flex;align-items:center;gap:18px}
.brand{font-family:'IBM Plex Mono',monospace;font-weight:700;font-size:16px;color:var(--text)}
.brand .tick{color:var(--amber)}
.brand .caret{display:inline-block;width:7px;height:15px;background:var(--amber);vertical-align:-2px;margin-left:2px;animation:blink 1.1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}
.nav .sp{flex:1}
.nav .links{display:flex;gap:16px;align-items:center;font-family:'IBM Plex Mono',monospace;font-size:13px}
.nav .links a{color:var(--dim)}
.nav .links a:hover{color:var(--amber);text-decoration:none}
.nav .links a.on{color:var(--text)}
.nav .who{font-family:'IBM Plex Mono',monospace;font-size:12px;color:var(--dim)}

/* --- layout --- */
.wrap{max-width:960px;margin:0 auto;padding:28px 20px 72px}
.ey{font-family:'IBM Plex Mono',monospace;font-size:12px;color:var(--amber-2);letter-spacing:.08em;margin-bottom:6px}
h1{font-family:'IBM Plex Mono',monospace;font-size:26px;font-weight:700;letter-spacing:-.01em;margin-bottom:4px}
.sub{color:var(--dim);font-size:14px}

/* stat strip */
.stats{display:flex;gap:10px;flex-wrap:wrap;margin:22px 0 18px}
.stat{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 14px;min-width:96px}
.stat .n{font-family:'IBM Plex Mono',monospace;font-size:22px;font-weight:700;color:var(--amber)}
.stat .k{font-family:'IBM Plex Mono',monospace;font-size:11px;color:var(--dim);text-transform:uppercase;letter-spacing:.06em}

/* toolbar */
.tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:18px}
input,select{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:7px;padding:8px 11px;font-size:13px;font-family:inherit}
input:focus,select:focus{border-color:var(--amber)}
.grow{flex:1}
.count{font-family:'IBM Plex Mono',monospace;font-size:12px;color:var(--dim)}
.btn{font-family:'IBM Plex Mono',monospace;font-size:12.5px;padding:8px 13px;border-radius:7px;border:1px solid var(--line);background:var(--panel-2);color:var(--text)}
.btn:hover{border-color:var(--amber)}
.btn.primary{background:var(--amber);border-color:var(--amber);color:#17140f;font-weight:600}
.btn.primary:hover{background:var(--amber-2)}
.btn.danger{color:var(--rust);border-color:color-mix(in srgb,var(--rust) 45%,var(--line))}
.btn.danger:hover{border-color:var(--rust)}
.btn.sm{padding:5px 9px;font-size:11.5px}

/* cards */
.card{background:var(--panel);border:1px solid var(--line);border-left:2px solid var(--amber);border-radius:10px;padding:16px 18px;margin-bottom:12px;box-shadow:0 12px 30px -24px var(--shadow)}
.card h2{font-family:'IBM Plex Mono',monospace;font-size:16px;font-weight:600;display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:5px}
.meta{font-family:'IBM Plex Mono',monospace;font-size:12px;color:var(--dim);margin-bottom:9px}
.field{font-size:13.5px;margin:6px 0;line-height:1.55}
.field b{color:var(--dim);font-weight:600;font-family:'IBM Plex Mono',monospace;font-size:12px}
.tag{display:inline-block;font-family:'IBM Plex Mono',monospace;font-size:11px;padding:2px 8px;border:1px solid var(--line);border-radius:999px;margin:3px 4px 0 0;color:var(--dim)}
.pill{font-family:'IBM Plex Mono',monospace;font-size:10.5px;padding:2px 8px;border-radius:999px;text-transform:uppercase;letter-spacing:.05em}
.pill.shipped{background:color-mix(in srgb,var(--green) 22%,transparent);color:var(--green)}
.pill.in-progress{background:color-mix(in srgb,var(--amber) 20%,transparent);color:var(--amber-2)}
.pill.prototype{background:color-mix(in srgb,var(--purple) 22%,transparent);color:var(--purple)}
.empty{text-align:center;color:var(--dim);padding:60px 0;font-family:'IBM Plex Mono',monospace;font-size:13px}

/* centered panel (account / states) */
.panel{max-width:460px;margin:8vh auto 0;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:26px}
.panel h1{font-size:20px;margin-bottom:10px}
.tokenbox{font-family:'IBM Plex Mono',monospace;font-size:12.5px;background:var(--bg);border:1px solid var(--line);border-radius:7px;padding:12px;word-break:break-all;color:var(--amber-2);margin:10px 0}
.note{font-size:13px;color:var(--dim);margin:8px 0}
.ok{color:var(--green)}
.warn{color:var(--rust)}

/* admin table */
table{width:100%;border-collapse:collapse;font-size:13px;margin-top:12px}
th,td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--line)}
th{font-family:'IBM Plex Mono',monospace;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--dim)}
td.mono{font-family:'IBM Plex Mono',monospace;font-size:12px}
.rowactions{display:flex;gap:6px;justify-content:flex-end}
tr.blocked td{opacity:.55}

/* landing */
.top{border-bottom:1px solid var(--line)}
.top .in{max-width:960px;margin:0 auto;padding:16px 20px;display:flex;align-items:center;gap:16px}
.top .sp{flex:1}
.top .links{display:flex;gap:16px;align-items:center;font-family:'IBM Plex Mono',monospace;font-size:13px}
.top .links a{color:var(--dim)}
.top .links a:hover{color:var(--amber);text-decoration:none}
.hero{padding:72px 0 40px}
.hero h1{font-size:clamp(30px,6vw,48px);margin-bottom:16px}
.hero .tagline{font-size:17px;color:var(--dim);max-width:56ch;line-height:1.6}
.cta-row{display:flex;gap:12px;margin-top:30px;flex-wrap:wrap}
.btn-lg{padding:12px 20px;font-size:14px}
.term{margin-top:44px;background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow:hidden;box-shadow:0 24px 60px -30px var(--shadow);max-width:640px}
.term-bar{display:flex;align-items:center;gap:7px;padding:11px 14px;background:var(--panel-2);border-bottom:1px solid var(--line)}
.term-bar i{width:10px;height:10px;border-radius:50%;background:var(--line);display:block}
.term-bar em{margin-left:8px;font-family:'IBM Plex Mono',monospace;font-size:12px;color:var(--dim);font-style:normal}
.term-body{padding:20px;font-family:'IBM Plex Mono',monospace;font-size:13px;line-height:1.7}
.term-body .c-comment{color:var(--dim)}
.term-body .c-cmd{color:var(--amber);font-weight:600}
.term-body .c-ok{color:var(--green)}
.lsec{padding:46px 0;border-top:1px dashed var(--line)}
.lsec h2{font-size:22px}
.lsec p{max-width:64ch}
.steps{display:grid;gap:16px;margin-top:22px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}
.step{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:16px 18px}
.step .n{font-family:'IBM Plex Mono',monospace;font-size:12px;color:var(--amber-2)}
.step h3{font-family:'IBM Plex Mono',monospace;font-size:15px;margin:6px 0}
.step p{font-size:13.5px;color:var(--dim);max-width:none}
.feat{list-style:none;margin-top:22px;display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}
.feat li{font-family:'IBM Plex Mono',monospace;font-size:14px;color:var(--text);padding-left:20px;position:relative}
.feat li::before{content:"$";position:absolute;left:0;color:var(--green)}
.feat li span{display:block;font-family:'Work Sans',sans-serif;font-size:13.5px;color:var(--dim);margin-top:3px}
footer.foot{border-top:1px solid var(--line);padding:24px 0;margin-top:20px;font-family:'IBM Plex Mono',monospace;font-size:12.5px;color:var(--dim)}
footer.foot .in{max-width:960px;margin:0 auto;padding:0 20px;display:flex;gap:16px;flex-wrap:wrap}
footer.foot .sp{flex:1}
/* auth card (sign-in / signed-out) */
.authwrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}
.authcard{width:100%;max-width:380px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:30px 26px;text-align:center;box-shadow:0 30px 70px -35px var(--shadow)}
.authcard h1{font-size:20px;margin:16px 0 8px}
.authline{background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:12px 14px;text-align:left;font-size:12.5px;line-height:1.7;margin-top:16px}
.authbtn{display:flex;align-items:center;justify-content:center;gap:9px;width:100%;margin-top:18px}
dialog{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:12px;max-width:620px;width:92%;padding:20px}
dialog h2{font-family:'IBM Plex Mono',monospace;font-size:16px;margin-bottom:10px}
textarea{width:100%;min-height:300px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:12px;font:12.5px/1.5 'IBM Plex Mono',ui-monospace,monospace}
`;

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=Work+Sans:wght@400;500;600&display=swap" rel="stylesheet">`;

interface Ctx {
  email: string | null;
  isAdmin: boolean;
}

function nav(ctx: Ctx, active: "home" | "account" | "admin"): string {
  const on = (k: string) => (active === k ? " on" : "");
  return `<div class="nav"><div class="in">
    <span class="brand mono">brag<span class="tick">·</span>tracker<span class="caret"></span></span>
    <span class="sp"></span>
    <nav class="links">
      <a href="/dashboard" class="${on("home")}">achievements</a>
      <a href="/account" class="${on("account")}">account</a>
      ${ctx.isAdmin ? `<a href="/admin" class="${on("admin")}">admin</a>` : ""}
      <a href="/auth/logout">sign out</a>
    </nav>
  </div></div>`;
}

function page(title: string, inner: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>${FONTS}<style>${STYLE}</style></head><body>${inner}</body></html>`;
}

function card(a: Achievement): string {
  const skills = a.skills.map((s) => `<span class="tag">${esc(s)}</span>`).join("");
  const links = a.links
    .map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label || l.url)}</a>`)
    .join(" · ");
  return `<div class="card" data-project="${esc(a.project)}">
    <h2>${esc(a.title)} <span class="pill ${esc(a.status)}">${esc(a.status)}</span></h2>
    <div class="meta">${esc(a.occurred_on)}${a.project ? " · " + esc(a.project) : ""}</div>
    <div class="field">${esc(a.summary)}</div>
    ${a.what_i_did ? `<div class="field"><b>what</b> ${esc(a.what_i_did)}</div>` : ""}
    ${a.impact ? `<div class="field"><b>impact</b> ${esc(a.impact)}</div>` : ""}
    ${a.complexity ? `<div class="field"><b>hard because</b> ${esc(a.complexity)}</div>` : ""}
    ${skills ? `<div class="field">${skills}</div>` : ""}
    ${links ? `<div class="field"><b>links</b> ${links}</div>` : ""}
  </div>`;
}

export function dashboardPage(items: Achievement[], ctx: Ctx): string {
  const projects = [...new Set(items.map((a) => a.project).filter(Boolean))];
  const count = (s: string) => items.filter((a) => a.status === s).length;
  const body =
    items.length === 0
      ? `<div class="empty">// nothing logged yet. Claude Code fills this in as you ship</div>`
      : items.map(card).join("");

  return page(
    "brag-tracker",
    `${nav(ctx, "home")}
<div class="wrap">
  <div class="ey">// your record</div>
  <h1>Achievements</h1>
  <div class="sub">Everything Claude Code logged as you shipped.</div>

  <div class="stats">
    <div class="stat"><div class="n">${items.length}</div><div class="k">total</div></div>
    <div class="stat"><div class="n">${count("shipped")}</div><div class="k">shipped</div></div>
    <div class="stat"><div class="n">${count("in-progress")}</div><div class="k">in progress</div></div>
  </div>

  <div class="tools">
    <input id="q" placeholder="filter text…" oninput="applyFilter()">
    <select id="proj" onchange="applyFilter()">
      <option value="">all projects</option>
      ${projects.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("")}
    </select>
    <span class="grow"></span>
    <button class="btn" onclick="doExport('resume')">résumé bullets</button>
    <button class="btn" onclick="doExport('linkedin')">LinkedIn post</button>
  </div>
  <div class="count" id="count"></div>
  <div id="list" style="margin-top:12px">${body}</div>
</div>

<dialog id="dlg">
  <h2 id="dlgTitle"></h2>
  <textarea id="dlgText" readonly></textarea>
  <div style="margin-top:12px;display:flex;gap:8px;align-items:center">
    <button class="btn primary" onclick="copyText()">copy</button>
    <button class="btn" onclick="document.getElementById('dlg').close()">close</button>
    <span class="count" id="copied"></span>
  </div>
</dialog>

<script>
function applyFilter(){
  const q=document.getElementById('q').value.toLowerCase();
  const proj=document.getElementById('proj').value;
  let shown=0;
  document.querySelectorAll('#list .card').forEach(c=>{
    const okText=c.textContent.toLowerCase().includes(q);
    const okProj=!proj||c.dataset.project===proj;
    const show=okText&&okProj;c.style.display=show?'':'none';if(show)shown++;
  });
  document.getElementById('count').textContent=shown+' shown';
}
async function doExport(fmt){
  const res=await fetch('/api/export?format='+fmt);const txt=await res.text();
  document.getElementById('dlgTitle').textContent=fmt==='linkedin'?'// LinkedIn post':'// résumé bullets';
  document.getElementById('dlgText').value=txt;document.getElementById('copied').textContent='';
  document.getElementById('dlg').showModal();
}
async function copyText(){await navigator.clipboard.writeText(document.getElementById('dlgText').value);document.getElementById('copied').textContent='copied ✓';}
applyFilter();
</script>`,
  );
}

export function accountPage(ctx: Ctx, opts: { newToken?: string } = {}): string {
  return page(
    "brag-tracker · account",
    `${nav(ctx, "account")}
<div class="wrap">
  <div class="ey">// account</div>
  <h1>Account</h1>
  <div class="panel" style="margin-top:20px">
    <div class="note">Signed in as</div>
    <div class="tokenbox">${esc(ctx.email ?? "unknown")}</div>

    <h1 style="font-size:16px;margin-top:22px">MCP API token</h1>
    <div class="note">Point your Claude Code MCP client at <span class="mono">/mcp</span> with this token as the bearer. Rotating issues a new one and <span class="warn">immediately breaks the old</span>.</div>
    ${
      opts.newToken
        ? `<div class="note ok">New token. Copy it now, it won't be shown again:</div><div class="tokenbox">${esc(opts.newToken)}</div>`
        : ""
    }
    <form method="POST" action="/account/rotate-token" onsubmit="return confirm('Rotate your API token? The current one stops working immediately.')">
      <button class="btn" type="submit">rotate API token</button>
    </form>
  </div>
</div>`,
  );
}

export function adminPage(users: User[], ctx: Ctx): string {
  const rows = users
    .map(
      (u) => `<tr class="${u.blocked ? "blocked" : ""}" data-id="${u.id}">
      <td class="mono">${u.id}</td>
      <td>${esc(u.name)}</td>
      <td class="mono">${esc(u.email)}</td>
      <td class="mono">${u.blocked ? '<span class="warn">blocked</span>' : "active"}</td>
      <td><div class="rowactions">
        ${
          u.blocked
            ? `<button class="btn sm" onclick="act(${u.id},'unblock')">unblock</button>`
            : `<button class="btn sm" onclick="act(${u.id},'block')">block</button>`
        }
        <button class="btn sm danger" onclick="del(${u.id},'${esc(u.email)}')">delete</button>
      </div></td>
    </tr>`,
    )
    .join("");

  return page(
    "brag-tracker · admin",
    `${nav(ctx, "admin")}
<div class="wrap">
  <div class="ey">// admin</div>
  <h1>Users</h1>
  <div class="sub">Block keeps them out; delete purges the account and every achievement.</div>
  <table>
    <thead><tr><th>id</th><th>name</th><th>email</th><th>status</th><th></th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
</div>
<script>
async function act(id,what){
  const r=await fetch('/admin/users/'+id+'/'+what,{method:'POST'});
  if(r.ok)location.reload();else alert('failed: '+r.status);
}
async function del(id,email){
  if(!confirm('Delete '+email+' and all their achievements? This cannot be undone.'))return;
  const r=await fetch('/admin/users/'+id,{method:'DELETE'});
  if(r.ok)location.reload();else alert('failed: '+r.status);
}
</script>`,
  );
}

// Blocked by admin.
export function blockedPage(email: string): string {
  return page(
    "brag-tracker",
    `<div class="panel" style="text-align:center">
      <h1>Access removed</h1>
      <div class="note">The account for <b>${esc(email)}</b> has been blocked by the admin.</div>
      <a class="btn" href="/auth/logout" style="display:inline-block;margin-top:12px">sign out</a>
    </div>`,
  );
}

// Public product intro shown at "/" when signed out. Doubles as the sign-in entry point,
// so typing a URL after logout lands here (never silently re-auths via Google SSO).
export function landingPage(signedIn = false): string {
  const navRight = signedIn
    ? `<a href="/dashboard">dashboard</a><a href="/auth/logout">sign out</a>`
    : `<a href="#how">how</a><a href="https://github.com/AkhileshThykkat/brag-tracker" target="_blank" rel="noopener">github</a><a href="/auth/google">sign in</a>`;
  const primaryCta = signedIn
    ? `<a class="btn primary btn-lg" href="/dashboard">open dashboard</a>`
    : `<a class="btn primary btn-lg" href="/auth/google">sign in with Google</a>`;
  return page(
    "brag-tracker · never forget what you built",
    `<header class="top"><div class="in">
      <span class="brand mono">brag<span class="tick">·</span>tracker</span>
      <span class="sp"></span>
      <nav class="links">${navRight}</nav>
    </div></header>

    <section class="hero"><div class="wrap">
      <div class="ey">// claude code + mcp</div>
      <h1>Never forget what you built.</h1>
      <p class="tagline">brag-tracker records your work automatically as Claude Code ships it, through a remote MCP server. Then it hands the record back, résumé-ready, from a private dashboard. No manual logging, no lost quarters.</p>
      <div class="cta-row">
        ${primaryCta}
        <a class="btn btn-lg" href="#how">how it works</a>
      </div>
      <div class="term">
        <div class="term-bar"><i></i><i></i><i></i><em>claude code</em></div>
        <div class="term-body">
          <div class="c-comment"># the moment you finish something</div>
          <div class="c-cmd">→ log_achievement "Shipped multi-tenant auth on Cloudflare Workers + D1"</div>
          <div class="c-ok">✓ logged achievement #7</div>
        </div>
      </div>
    </div></section>

    <section class="lsec" id="why"><div class="wrap">
      <div class="section-tag">// why</div>
      <h2>The work happens. The record doesn't.</h2>
      <p>You ship all year, then at review time you cannot reconstruct half of it. Manual logging never survives a busy week, so the record just never gets written. brag-tracker removes the manual step: Claude Code already knows what it did, so it writes the entry for you.</p>
    </div></section>

    <section class="lsec" id="how"><div class="wrap">
      <div class="section-tag">// how it works</div>
      <h2>Three moving parts</h2>
      <div class="steps">
        <div class="step"><div class="n">01</div><h3>Connect</h3><p>Point your Claude Code MCP client at the Worker with your personal API token. One command.</p></div>
        <div class="step"><div class="n">02</div><h3>Ship</h3><p>As work gets done, Claude Code calls log_achievement. Title, what you did, impact, skills. Nothing typed by hand.</p></div>
        <div class="step"><div class="n">03</div><h3>Export</h3><p>Read your history on a private dashboard and copy it out as résumé bullets or a LinkedIn post.</p></div>
      </div>
    </div></section>

    <section class="lsec" id="features"><div class="wrap">
      <div class="section-tag">// features</div>
      <h2>What it does</h2>
      <ul class="feat">
        <li>Auto-logged by Claude Code<span>Entries are written by the model as work completes, not by hand.</span></li>
        <li>Private and multi-tenant<span>Every achievement is scoped to your account. Nobody sees anyone else's.</span></li>
        <li>Sign in with Google<span>Session identity is a signed cookie, so it cannot be forged.</span></li>
        <li>Résumé and LinkedIn export<span>Copy ready-to-paste bullets or a narrative post in one click.</span></li>
        <li>Sanitized by design<span>The tool prompts record work in generalized terms, never proprietary internals.</span></li>
        <li>Your API token, self-service<span>Rotate your MCP token any time from the account page.</span></li>
      </ul>
    </div></section>

    <footer class="foot"><div class="in">
      <span>brag<span class="tick" style="color:var(--amber)">·</span>tracker</span>
      <span class="sp"></span>
      <a href="https://github.com/AkhileshThykkat/brag-tracker" target="_blank" rel="noopener">github.com/AkhileshThykkat</a>
    </div></footer>`,
  );
}

// Branded sign-in card for deep links (/account, /admin) when there's no session.
export function loginPage(): string {
  return page("brag-tracker · sign in", authCard("// sign in", "Welcome back", "Sign in with Google to reach your private dashboard.", "sign in with Google"));
}

// After sign-out. Deliberately does NOT bounce to /auth/google, else Google SSO would
// silently re-authenticate and it'd look like logout did nothing.
export function loggedOutPage(): string {
  return page("brag-tracker · signed out", authCard("// session cleared", "Signed out", "Your session on this device is cleared.", "sign back in"));
}

// Shared centered auth card: brand, a mono terminal accent line, headline, and the
// full-width Google button. One look for sign-in and signed-out.
function authCard(eyebrow: string, heading: string, note: string, cta: string): string {
  return `<div class="authwrap"><div class="authcard">
    <div class="brand mono" style="font-size:20px">brag<span class="tick">·</span>tracker</div>
    <div class="authline mono"><span class="c-comment">${esc(eyebrow)}</span><br><span class="c-cmd">$ auth --provider google</span></div>
    <h1>${esc(heading)}</h1>
    <div class="note">${esc(note)}</div>
    <a class="btn primary btn-lg authbtn" href="/auth/google">
      <svg width="15" height="15" viewBox="0 0 48 48" aria-hidden="true" style="vertical-align:-2px"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.9 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.6 6.1 29.6 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.6 6.1 29.6 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.3C29.2 34.9 26.7 36 24 36c-5.3 0-9.7-3.1-11.3-7.5l-6.5 5C9.6 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4 5.5l6.3 5.3C41.6 35.6 44 30.3 44 24c0-1.3-.1-2.3-.4-3.5z"/></svg>
      ${esc(cta)}
    </a>
    <div class="note" style="margin-top:16px"><a href="/">back to home</a></div>
  </div></div>`;
}

// A signed-in non-admin hit an admin-only page.
export function forbiddenPage(): string {
  return page(
    "brag-tracker",
    `<div class="panel" style="text-align:center">
      <h1>Not allowed</h1>
      <div class="note">Admin only.</div>
      <a class="btn" href="/" style="display:inline-block;margin-top:12px">back</a>
    </div>`,
  );
}
