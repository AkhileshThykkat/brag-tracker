import type { Achievement, User } from "../types";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Design language: adapted from Akhilesh's portfolio — warm paper, burnt orange,
// hairline rules, editorial rows, compact metadata, and a restrained sans/mono pairing.
const STYLE = `
:root{--bg:#faf7f0;--panel:#f2eee6;--panel-2:#ece8de;--line:#dcd6ca;--text:#1a1916;--dim:#625e55;--amber:#bd4f17;--amber-2:#9f3f10;--green:#55703f;--purple:#6f4fd6;--rust:#a8402a;--ring:#bd4f17;color-scheme:light}
@media(prefers-color-scheme:dark){:root:not([data-theme]){--bg:#0d0d0c;--panel:#171715;--panel-2:#21211e;--line:#302f2a;--text:#f4f1ea;--dim:#aaa59a;--amber:#e56c24;--amber-2:#f28a43;--green:#9dbb86;--purple:#b79bff;--rust:#ef8d73;--ring:#e56c24;color-scheme:dark}}
:root[data-theme="light"]{--bg:#faf7f0;--panel:#f2eee6;--panel-2:#ece8de;--line:#dcd6ca;--text:#1a1916;--dim:#625e55;--amber:#bd4f17;--amber-2:#9f3f10;--green:#55703f;--purple:#6f4fd6;--rust:#a8402a;--ring:#bd4f17;color-scheme:light}
:root[data-theme="dark"]{--bg:#0d0d0c;--panel:#171715;--panel-2:#21211e;--line:#302f2a;--text:#f4f1ea;--dim:#aaa59a;--amber:#e56c24;--amber-2:#f28a43;--green:#9dbb86;--purple:#b79bff;--rust:#ef8d73;--ring:#e56c24;color-scheme:dark}
*{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth}
body{background:var(--bg);color:var(--text);font-family:'Inter',ui-sans-serif,system-ui,-apple-system,sans-serif;line-height:1.55;-webkit-font-smoothing:antialiased;min-height:100vh;background-image:radial-gradient(circle at 82% -18%,color-mix(in srgb,var(--amber) 8%,transparent),transparent 28rem)}
.mono{font-family:'SFMono-Regular',Consolas,'Liberation Mono',monospace}
a{color:inherit;text-decoration:none}a:hover{text-decoration:none;color:var(--amber)}
button{font-family:inherit;cursor:pointer;background:none;color:inherit;border:0}:focus-visible{outline:2px solid var(--ring);outline-offset:3px}
.nav{z-index:20;position:sticky;top:0;background:color-mix(in srgb,var(--bg) 86%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid transparent}
.nav:has(.on){border-bottom-color:var(--line)}
.nav .in{max-width:1216px;margin:0 auto;padding:15px 24px;display:flex;align-items:center;gap:24px}
.brand{font-size:14px;text-transform:uppercase;letter-spacing:.12em;white-space:nowrap;font-weight:800}.brand .tick{color:var(--amber)}.brand .caret{display:inline-block;width:5px;height:14px;background:var(--amber);vertical-align:-2px;margin-left:3px;animation:blink 1.1s steps(1) infinite}@keyframes blink{50%{opacity:0}}
.nav .sp{flex:1}.nav .links{display:flex;gap:22px;align-items:center;font-size:12px;text-transform:uppercase;letter-spacing:.1em;font-weight:600}.nav .links a{color:var(--dim);transition:color .2s ease}.nav .links a:hover,.nav .links a.on{color:var(--text)}
.theme-control{display:inline-flex;align-items:center;gap:7px;padding:8px 11px;border:1px solid var(--line);border-radius:999px;background:color-mix(in srgb,var(--panel) 92%,transparent);font:11px/1 'SFMono-Regular',Consolas,monospace;letter-spacing:.04em;color:var(--dim);backdrop-filter:blur(10px);transition:border-color .2s ease,color .2s ease,transform .2s ease}.theme-control:hover{border-color:var(--amber);color:var(--text);transform:translateY(-1px)}.theme-control:active{transform:translateY(0)}.theme-control .theme-icon{font-size:14px;color:var(--amber)}.theme-control b{color:var(--text);font-weight:700}.theme-floating{position:fixed;right:24px;bottom:20px;z-index:50;box-shadow:0 8px 24px color-mix(in srgb,var(--text) 10%,transparent)}
.wrap{max-width:1216px;margin:0 auto;padding:52px 24px 88px}.ey{display:inline-flex;align-items:center;gap:12px;font-size:11px;color:var(--amber);text-transform:uppercase;letter-spacing:.12em;font-weight:700;margin-bottom:16px}.ey::before{content:"";width:28px;height:1px;background:var(--amber)}
h1{font-size:clamp(2.5rem,5vw,5rem);font-weight:800;letter-spacing:-.055em;line-height:.98;margin-bottom:16px;max-width:12ch}.sub{color:var(--dim);font-size:clamp(1rem,1rem + .2vw,1.15rem);max-width:56ch;line-height:1.6}
.stats{display:flex;gap:0;flex-wrap:wrap;margin:48px 0 28px;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}.stat{padding:18px 28px 18px 0;margin-right:28px;min-width:112px}.stat .n{font-size:2rem;line-height:1;font-weight:800;letter-spacing:-.04em;color:var(--amber)}.stat .k{font-size:11px;color:var(--dim);text-transform:uppercase;letter-spacing:.1em;margin-top:8px;font-weight:700}
.tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:14px 0;border-bottom:1px solid var(--line);margin-bottom:4px}.tools input,.tools select{min-height:44px}.tools .btn{min-height:44px}input,select{background:transparent;color:var(--text);border:1px solid var(--line);border-radius:4px;padding:10px 12px;font-size:14px;font-family:inherit}input::placeholder{color:var(--dim)}input:focus,select:focus{border-color:var(--amber)}.grow{flex:1}.count{font-size:11px;color:var(--dim);letter-spacing:.04em}.btn{font-size:12px;text-transform:uppercase;letter-spacing:.1em;padding:10px 15px;border-radius:4px;border:1px solid var(--line);background:transparent;color:var(--text);font-weight:700;transition:background .2s ease,border-color .2s ease,color .2s ease}.btn:hover{border-color:var(--amber);color:var(--amber)}.btn.primary{background:var(--amber);border-color:var(--amber);color:#fff8ef}.btn.primary:hover{background:var(--amber-2);color:#fff8ef}.btn.danger{color:var(--rust);border-color:color-mix(in srgb,var(--rust) 45%,var(--line))}.btn.danger:hover{border-color:var(--rust)}.btn.sm{padding:7px 10px;font-size:10px}
.card{background:transparent;border:0;border-top:1px solid var(--line);border-radius:0;padding:28px 0 30px 60px;margin:0;position:relative;transition:padding-left .25s ease}.card::before{content:"";position:absolute;left:0;top:0;width:2px;height:100%;background:var(--amber);transform:scaleY(0);transform-origin:top;transition:transform .35s ease}.card:hover{padding-left:68px}.card:hover::before{transform:scaleY(1)}.card-index{position:absolute;left:0;top:28px;font-size:1.25rem;line-height:1;font-weight:800;color:var(--dim);transition:color .2s ease}.card:hover .card-index{color:var(--amber)}.card h2{font-size:clamp(1.35rem,1.2rem + .4vw,1.8rem);font-weight:700;letter-spacing:-.025em;display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:6px}.meta{font-size:11px;color:var(--dim);margin-bottom:12px}.field{font-size:15px;margin:8px 0;line-height:1.6;max-width:72ch}.field b{color:var(--dim);font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:.08em;margin-right:5px}.tag{display:inline-block;font-size:11px;padding:4px 8px;border:1px solid var(--line);border-radius:4px;margin:4px 5px 0 0;color:var(--dim)}.pill{font-size:10px;padding:3px 7px;border:1px solid var(--line);border-radius:4px;text-transform:uppercase;letter-spacing:.1em;color:var(--dim);font-weight:700}.pill.shipped{color:var(--green);border-color:color-mix(in srgb,var(--green) 55%,var(--line))}.pill.in-progress{color:var(--amber);border-color:var(--amber)}.pill.prototype{color:var(--purple);border-color:var(--purple)}.pill.kind-personal{color:var(--amber);border-color:var(--amber)}.pill.kind-diary{color:var(--purple);border-color:var(--purple)}.empty{text-align:left;color:var(--dim);padding:56px 0;font-size:14px}.cardactions{display:flex;gap:8px;margin-top:18px;padding-top:14px}

/* edit dialog form: the global textarea{min-height:300px} is for the export box —
   forms need short, resizable fields, so override it here. */
.editform{display:flex;flex-direction:column;gap:12px;margin-top:4px}
.editform label{display:flex;flex-direction:column;gap:4px;font-family:'SFMono-Regular',Consolas,monospace;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--dim)}
.editform .hint{text-transform:none;letter-spacing:0;color:var(--dim);opacity:.8}
.editform input,.editform select,.editform textarea{font-family:'Inter',ui-sans-serif,system-ui,sans-serif;font-size:13.5px;text-transform:none;letter-spacing:0;color:var(--text)}
.editform textarea{min-height:64px;resize:vertical;font:13.5px/1.5 'Inter',ui-sans-serif,system-ui,sans-serif}
.editrow{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}
.editactions{display:flex;gap:8px;align-items:center;margin-top:4px}
.dlgactions{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}
@media(max-width:560px){.editrow{grid-template-columns:1fr}}

/* centered panel (account / states) */
.panel{max-width:560px;margin:8vh auto 0;background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:32px}
.panel h1{font-size:20px;margin-bottom:10px}
.tokenbox{font-family:'SFMono-Regular',Consolas,monospace;font-size:12px;background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:12px;word-break:break-all;color:var(--amber-2);margin:10px 0}
.note{font-size:13px;color:var(--dim);margin:8px 0}
.ok{color:var(--green)}
.warn{color:var(--rust)}

/* admin table */
table{width:100%;border-collapse:collapse;font-size:13px;margin-top:12px}
th,td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--line)}
th{font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--dim)}
td.mono{font-family:'SFMono-Regular',Consolas,monospace;font-size:12px}
.rowactions{display:flex;gap:6px;justify-content:flex-end}
tr.blocked td{opacity:.55}

/* landing */
.top{border-bottom:1px solid var(--line)}
.top .in{max-width:960px;margin:0 auto;padding:16px 20px;display:flex;align-items:center;gap:16px}
.top .sp{flex:1}
.top .links{display:flex;gap:16px;align-items:center;font-family:'SFMono-Regular',Consolas,monospace;font-size:13px}
.top .links a{color:var(--dim)}
.top .links a:hover{color:var(--amber);text-decoration:none}
.cta-row{display:flex;gap:12px;margin-top:30px;flex-wrap:wrap}
.btn-lg{padding:12px 20px;font-size:14px}
.section-tag{font-family:'SFMono-Regular',Consolas,monospace;font-size:12px;color:var(--amber-2);margin-bottom:8px}
.band{padding:52px 0;border-top:1px dashed var(--line)}
.band h2{font-size:23px;margin-bottom:6px}
.band p{color:var(--dim);max-width:64ch}
/* landing */
.lx-hero{padding:58px 0 46px}
.lx-grid{display:grid;grid-template-columns:1.05fr .95fr;gap:44px;align-items:center}
.lx-h1{font-size:clamp(28px,5vw,44px);line-height:1.12;margin-bottom:16px}
.lx-hero .tagline{font-size:16.5px;color:var(--dim);max-width:52ch;line-height:1.6}
.lx-trust{margin-top:20px;font-size:12px;color:var(--dim)}
.lx-card{margin:0;transform:none}
.lx-cardbody{opacity:1;transition:opacity .38s ease;min-height:232px;display:flex;flex-direction:column}
.lx-cardbody .field:last-child{margin-top:auto;padding-top:6px}
.lx-caption{margin-top:12px;font-size:11px;color:var(--dim);text-align:center}
.lx-loop{display:grid;grid-template-columns:1fr auto 1fr auto 1fr;gap:14px;align-items:stretch;margin-top:24px}
.lx-step{background:transparent;border:1px solid var(--line);border-radius:4px;padding:18px}
.lx-step .ln{font-family:'SFMono-Regular',Consolas,monospace;font-size:12px;color:var(--amber-2)}
.lx-step h3{font-family:'SFMono-Regular',Consolas,monospace;font-size:15px;margin:6px 0}
.lx-step p{font-size:13.5px;color:var(--dim);max-width:none}
.lx-arrow{color:var(--amber);font-size:20px;display:flex;align-items:center;justify-content:center}
.lx-ba{display:grid;grid-template-columns:1fr auto 1fr;gap:16px;align-items:center;margin-top:22px}
.lx-bacol{background:transparent;border:1px solid var(--line);border-radius:4px;padding:16px}
.lx-bah{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--dim);margin-bottom:9px}
.lx-raw{font-size:12.5px;line-height:1.5;color:var(--rust);word-break:break-word}
.lx-baarrow{color:var(--amber);font-size:20px;display:flex;align-items:center;justify-content:center}
.lx-cta{padding:62px 0;border-top:1px solid var(--line);background:var(--panel)}
.lx-cta h2{font-size:26px}
.lx-cta p{color:var(--dim);max-width:46ch}
.docs-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:22px}.docs-card{border:1px solid var(--line);padding:20px;background:color-mix(in srgb,var(--panel) 42%,transparent)}.docs-card h2{font-size:17px;margin-bottom:7px}.docs-card p,.docs-card li{font-size:13.5px;color:var(--dim)}.docs-card ol,.docs-card ul{padding-left:20px;margin-top:10px}.docs-card li+li{margin-top:7px}.codeblock{display:block;overflow:auto;margin-top:12px;padding:14px;background:var(--bg);border:1px solid var(--line);color:var(--text);font:12px/1.65 'SFMono-Regular',Consolas,monospace;white-space:pre}.docs-note{font-size:12px;color:var(--dim);margin-top:12px}.docs-note a{text-decoration:underline;text-underline-offset:3px}
@media(max-width:820px){
  .lx-grid{grid-template-columns:1fr;gap:28px}
  .lx-card{transform:none}
  .lx-loop{grid-template-columns:1fr}
  .lx-ba{grid-template-columns:1fr}
  .lx-arrow,.lx-baarrow{transform:rotate(90deg)}
}
.feat{list-style:none;margin-top:22px;display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}
.feat li{font-family:'SFMono-Regular',Consolas,monospace;font-size:14px;color:var(--text);padding-left:20px;position:relative}
.feat li::before{content:"$";position:absolute;left:0;color:var(--green)}
.feat li span{display:block;font-family:'Inter',ui-sans-serif,system-ui,sans-serif;font-size:13.5px;color:var(--dim);margin-top:3px}
footer.foot{border-top:1px solid var(--line);padding:24px 0;margin-top:20px;font-family:'SFMono-Regular',Consolas,monospace;font-size:12.5px;color:var(--dim)}
footer.foot .in{max-width:960px;margin:0 auto;padding:0 20px;display:flex;gap:16px;flex-wrap:wrap}
footer.foot .sp{flex:1}
/* auth card (sign-in / signed-out) */
.authwrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}
.authcard{width:100%;max-width:420px;background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:34px 30px;text-align:center}
.authcard h1{font-size:20px;margin:16px 0 8px}
.authline{background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:12px 14px;text-align:left;font-size:12.5px;line-height:1.7;margin-top:16px}
.authbtn{display:flex;align-items:center;justify-content:center;gap:9px;width:100%;margin-top:18px}
/* margin:auto restores centering — the global reset above (star margin:0) kills the UA
   dialog's auto-margin, which otherwise pins showModal() dialogs to the top. */
dialog{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:4px;max-width:680px;width:92%;padding:24px;margin:auto}
dialog::backdrop{background:rgba(0,0,0,.5)}
dialog h2{font-family:'SFMono-Regular',Consolas,monospace;font-size:16px;margin-bottom:10px}
textarea{width:100%;min-height:300px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:4px;padding:12px;font:12.5px/1.5 'SFMono-Regular',Consolas,monospace}
@media(max-width:700px){.nav .in{padding:13px 18px;flex-wrap:wrap;gap:12px}.nav .links{order:3;overflow:auto;width:100%;gap:18px;padding-top:10px;border-top:1px solid var(--line);font-size:11px}.wrap{padding:38px 18px 64px}.card{padding:24px 0}.card:hover{padding-left:8px}.card::before{display:none}.card-index{position:static;display:inline-block;margin-bottom:10px;font-size:1rem}.stats{margin-top:36px}.stat{padding-right:18px;margin-right:18px}.tools .grow{display:none}.tools .btn{flex:1}.lx-grid{grid-template-columns:1fr;gap:28px}.lx-loop,.lx-ba,.docs-grid{grid-template-columns:1fr}.lx-arrow,.lx-baarrow{transform:rotate(90deg)}.editrow{grid-template-columns:1fr}.theme-floating{right:14px;bottom:14px}}
`;

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">`;

const THEME_BOOTSTRAP = `<script>(function(){try{var t=localStorage.getItem('bragger.theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;}catch(e){}})();</script>`;

const THEME_CONTROL = `<button class="theme-control" type="button" data-theme-control aria-label="Theme: system. Click to change" title="Theme: system"><span class="theme-icon" aria-hidden="true">◐</span><span>theme: <b data-theme-label aria-live="polite">system</b></span></button>`;

const THEME_SCRIPT = `<script>(function(){var key='bragger.theme',modes=['system','light','dark'],control=document.querySelector('[data-theme-control]');if(!control)return;var label=control.querySelector('[data-theme-label]');function mode(){var t=document.documentElement.dataset.theme;return t==='light'||t==='dark'?t:'system';}function setTheme(next){if(next==='system'){delete document.documentElement.dataset.theme;}else{document.documentElement.dataset.theme=next;}try{localStorage.setItem(key,next);}catch(e){}if(label)label.textContent=next;control.setAttribute('aria-label','Theme: '+next+'. Click to change');control.title='Theme: '+next;}setTheme((function(){try{var t=localStorage.getItem(key);return modes.indexOf(t)>=0?t:'system';}catch(e){return 'system';}})());control.addEventListener('click',function(){setTheme(modes[(modes.indexOf(mode())+1)%modes.length]);});})();</script>`;

interface Ctx {
  email: string | null;
  isAdmin: boolean;
}

function nav(ctx: Ctx, active: "home" | "account" | "admin" | "notwork" | "connect" | "selfhost"): string {
  const on = (k: string) => (active === k ? " on" : "");
  // /connect is reachable logged-out, so the nav has to work without an identity: show only
  // the public link + a sign-in, and hide the account-scoped links until there's a session.
  const loggedIn = Boolean(ctx.email);
  const links = loggedIn
    ? `<a href="/dashboard" class="${on("home")}">achievements</a>
       <a href="/personal" class="${on("notwork")}">not work</a>
       <a href="/connect" class="${on("connect")}">connect</a>
       <a href="/self-host" class="${on("selfhost")}">self-host</a>
       <a href="/account" class="${on("account")}">account</a>
       ${ctx.isAdmin ? `<a href="/admin" class="${on("admin")}">admin</a>` : ""}
       <a href="/auth/logout">sign out</a>`
    : `<a href="/connect" class="${on("connect")}">connect</a>
       <a href="/self-host" class="${on("selfhost")}">self-host</a>
       <a href="/dashboard">sign in</a>`;
  return `<div class="nav"><div class="in">
    <a href="/" class="brand mono" style="text-decoration:none;color:inherit">brag<span class="tick">·</span>tracker<span class="caret"></span></a>
    <span class="sp"></span>
    <nav class="links">${links}${THEME_CONTROL}</nav>
  </div></div>`;
}

function page(title: string, inner: string): string {
  const hasThemeNav = inner.includes('class="nav"') || inner.includes('class="top"');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>${THEME_BOOTSTRAP}${FONTS}<style>${STYLE}</style></head><body>${inner}${hasThemeNav ? "" : THEME_CONTROL.replace('class="theme-control"', 'class="theme-control theme-floating"')}${THEME_SCRIPT}</body></html>`;
}

function card(a: Achievement, actions = false): string {
  const skills = a.skills.map((s) => `<span class="tag">${esc(s)}</span>`).join("");
  const links = a.links
    .map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label || l.url)}</a>`)
    .join(" · ");
  // Actions render only on the dashboard (actions=true), never on the read-only "not work" page.
  const actionRow = actions
    ? `<div class="cardactions">
        <button class="btn sm" onclick="openEdit(${a.id})">edit</button>
        <button class="btn sm danger" onclick="delCard(${a.id})">delete</button>
      </div>`
    : "";
  return `<div class="card" data-id="${a.id}" data-project="${esc(a.project)}">
    <div class="card-index mono">${String(a.id).padStart(2, "0")}</div>
    <h2>${esc(a.title)} <span class="pill ${esc(a.status)}">${esc(a.status)}</span></h2>
    <div class="meta">${esc(a.occurred_on)}${a.project ? " · " + esc(a.project) : " · unassigned"}</div>
    <div class="field">${esc(a.summary)}</div>
    ${a.what_i_did ? `<div class="field"><b>what</b> ${esc(a.what_i_did)}</div>` : ""}
    ${a.impact ? `<div class="field"><b>impact</b> ${esc(a.impact)}</div>` : ""}
    ${a.complexity ? `<div class="field"><b>hard because</b> ${esc(a.complexity)}</div>` : ""}
    ${skills ? `<div class="field">${skills}</div>` : ""}
    ${links ? `<div class="field"><b>links</b> ${links}</div>` : ""}
    ${actionRow}
  </div>`;
}

export function dashboardPage(items: Achievement[], ctx: Ctx): string {
  const projects = [...new Set(items.map((a) => a.project).filter(Boolean))];
  const count = (s: string) => items.filter((a) => a.status === s).length;
  const body =
    items.length === 0
      ? `<div class="empty">// nothing logged yet. Claude Code fills this in as you ship</div>`
      : items.map((a) => card(a, true)).join("");

  return page(
    "brag-tracker",
    `${nav(ctx, "home")}
<div class="wrap">
  <div class="ey">your record</div>
  <h1>Work, kept as it happens.</h1>
  <div class="sub">A running record of the things you shipped, fixed, and figured out.</div>

  <div class="stats">
    <div class="stat"><div class="n">${items.length}</div><div class="k">all work</div></div>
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

<dialog id="editDlg">
  <h2>// edit achievement</h2>
  <form id="editForm" class="editform" onsubmit="return saveEdit(event)">
    <label>title<input name="title" required></label>
    <label>summary<textarea name="summary" required></textarea></label>
    <div class="editrow">
      <label>status<select name="status">
        <option value="shipped">shipped</option>
        <option value="in-progress">in-progress</option>
        <option value="prototype">prototype</option>
      </select></label>
      <label>date<input name="occurred_on" type="date"></label>
      <label>project<input name="project"></label>
    </div>
    <label>what I did<textarea name="what_i_did"></textarea></label>
    <label>impact<textarea name="impact"></textarea></label>
    <label>hard because<textarea name="complexity"></textarea></label>
    <label>skills <span class="hint">comma-separated</span><input name="skills"></label>
    <label>links <span class="hint">one per line, "label | url"</span><textarea name="links"></textarea></label>
    <div class="editactions">
      <button class="btn primary" type="submit">save</button>
      <button class="btn" type="button" onclick="document.getElementById('editDlg').close()">cancel</button>
      <span class="count warn" id="editErr"></span>
    </div>
  </form>
</dialog>

<dialog id="confirmDlg">
  <h2 id="confirmTitle">// confirm</h2>
  <div class="note" id="confirmMsg"></div>
  <div class="dlgactions">
    <button class="btn" id="confirmCancel">cancel</button>
    <button class="btn primary" id="confirmOk">confirm</button>
  </div>
</dialog>

<dialog id="noticeDlg">
  <h2 id="noticeTitle">// notice</h2>
  <div class="note" id="noticeMsg"></div>
  <div class="dlgactions">
    <button class="btn primary" id="noticeOk">ok</button>
  </div>
</dialog>

<script>
var editId=null;

// Themed replacements for the browser's native confirm()/alert() so prompts match the
// app's look. Both return a Promise; Esc (the dialog 'cancel' event) resolves like cancel.
function uiConfirm(msg,opts){
  opts=opts||{};
  return new Promise(function(resolve){
    var d=document.getElementById('confirmDlg'),ok=document.getElementById('confirmOk'),cancel=document.getElementById('confirmCancel');
    document.getElementById('confirmTitle').textContent=opts.title||'// confirm';
    document.getElementById('confirmMsg').textContent=msg;
    ok.textContent=opts.okLabel||'confirm';
    ok.className='btn '+(opts.danger?'danger':'primary');
    function done(v){ok.onclick=null;cancel.onclick=null;d.close();resolve(v);}
    ok.onclick=function(){done(true);};
    cancel.onclick=function(){done(false);};
    d.addEventListener('cancel',function(){resolve(false);},{once:true});
    d.showModal();
  });
}
function uiAlert(msg,opts){
  opts=opts||{};
  return new Promise(function(resolve){
    var d=document.getElementById('noticeDlg'),ok=document.getElementById('noticeOk');
    document.getElementById('noticeTitle').textContent=opts.title||'// notice';
    document.getElementById('noticeMsg').textContent=msg;
    function done(){ok.onclick=null;d.close();resolve();}
    ok.onclick=done;
    d.addEventListener('cancel',function(){resolve();},{once:true});
    d.showModal();
  });
}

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

async function openEdit(id){
  const r=await fetch('/api/achievements/'+id);
  if(!r.ok){await uiAlert('could not load entry: '+r.status);return;}
  const a=await r.json();
  editId=id;
  const f=document.getElementById('editForm');
  f.title.value=a.title||'';
  f.summary.value=a.summary||'';
  f.status.value=a.status||'shipped';
  f.occurred_on.value=a.occurred_on||'';
  f.project.value=a.project||'';
  f.what_i_did.value=a.what_i_did||'';
  f.impact.value=a.impact||'';
  f.complexity.value=a.complexity||'';
  f.skills.value=(a.skills||[]).join(', ');
  f.links.value=(a.links||[]).map(function(l){return l.label+' | '+l.url;}).join('\\n');
  document.getElementById('editErr').textContent='';
  document.getElementById('editDlg').showModal();
}
async function saveEdit(ev){
  ev.preventDefault();
  const f=document.getElementById('editForm');
  const patch={
    title:f.title.value.trim(),
    summary:f.summary.value.trim(),
    status:f.status.value,
    occurred_on:f.occurred_on.value,
    project:f.project.value,
    what_i_did:f.what_i_did.value,
    impact:f.impact.value,
    complexity:f.complexity.value,
    skills:f.skills.value.split(',').map(function(s){return s.trim();}).filter(Boolean),
    links:f.links.value.split('\\n').map(function(line){
      const i=line.indexOf('|');
      if(i<0){const u=line.trim();return u?{label:u,url:u}:null;}
      return {label:line.slice(0,i).trim(),url:line.slice(i+1).trim()};
    }).filter(function(l){return l&&l.url;}),
  };
  const r=await fetch('/api/achievements/'+editId,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(patch)});
  if(!r.ok){
    const e=await r.json().catch(function(){return {};});
    document.getElementById('editErr').textContent='save failed: '+(e.error||r.status);
    return false;
  }
  const res=await r.json().catch(function(){return {};});
  // An edit re-runs the work/non-work classifier. If it now reads as personal/diary the
  // entry leaves the dashboard for /personal — say so instead of it silently vanishing.
  if(res.quarantined)await uiAlert(res.note||'This entry was moved to "Not work" and no longer shows here.',{title:'// moved to not work'});
  location.reload();
  return false;
}
async function delCard(id){
  if(!(await uiConfirm('Delete this achievement? This cannot be undone.',{okLabel:'delete',danger:true})))return;
  const r=await fetch('/api/achievements/'+id,{method:'DELETE'});
  if(r.ok)location.reload();else await uiAlert('delete failed: '+r.status);
}
applyFilter();
</script>`,
  );
}

// Quarantine page: entries the classifier flagged as personal/diary. Kept out of the main
// dashboard and every export; shown here so nothing the user said is silently lost.
export function personalPage(items: Achievement[], ctx: Ctx): string {
  const notWorkCard = (a: Achievement): string =>
    card(a).replace('<span class="pill ' , `<span class="pill kind-${esc(a.kind)}">${esc(a.kind)}</span> <span class="pill `);
  const body =
    items.length === 0
      ? `<div class="empty">// nothing here. Non-work entries (personal wins, journal notes) would land here, never on your résumé</div>`
      : items.map(notWorkCard).join("");
  return page(
    "brag-tracker · not work",
    `${nav(ctx, "notwork")}
<div class="wrap">
  <div class="ey">// set aside</div>
  <h1>Not work</h1>
  <div class="sub">brag-tracker is for work achievements. These were flagged as personal or diary entries, so they stay off your résumé and LinkedIn exports.</div>
  <div id="list" style="margin-top:16px">${body}</div>
</div>`,
  );
}

// In-app connect guide: how to point any MCP agent at this server. mcpUrl is the live
// endpoint (from SITE_URL). Two paths — OAuth for GUI clients, static token for CLI/curl.
export function connectPage(mcpUrl: string, ctx: Ctx): string {
  const agents: [string, string][] = [
    ["Claude.ai (web/desktop)", "Settings → Connectors → Add custom connector → paste the URL above"],
    ["Claude Code (CLI)", `claude mcp add --transport http brag-tracker ${mcpUrl} --scope user`],
    ["ChatGPT", "Settings → Connectors (developer mode) → Add → paste the URL above"],
    ["Cursor", `~/.cursor/mcp.json → { "mcpServers": { "brag-tracker": { "url": "${mcpUrl}" } } }`],
    ["VS Code / Windsurf", "Add an MCP server of type HTTP with the URL above"],
  ];
  const rows = agents
    .map(([name, how]) => `<tr><td>${esc(name)}</td><td class="mono">${esc(how)}</td></tr>`)
    .join("");
  return page(
    "brag-tracker · connect",
    `${nav(ctx, "connect")}
<div class="wrap">
  <div class="ey">// connect</div>
  <h1>Connect your AI agent</h1>
  <div class="sub">Point any MCP-capable agent at brag-tracker. It logs your work automatically as you ship.</div>

  <div class="panel" style="margin-top:20px">
    <div class="note">MCP server URL</div>
    <div class="tokenbox" id="mcpUrl">${esc(mcpUrl)}</div>
    <button class="btn" onclick="copyUrl()" style="margin-top:10px">copy URL</button>
    <span class="count" id="copied"></span>
  </div>

  <h1 style="font-size:16px;margin-top:26px">Option A — OAuth <span class="note" style="font-weight:400">(recommended, any client)</span></h1>
  <div class="note">Paste the URL into your client's "add MCP server / connector" box. It sends you through Google sign-in and a one-tap approval, then stores the token itself. Nothing to copy.</div>
  <table style="margin-top:14px">
    <thead><tr><th>client</th><th>how to add</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>

  <h1 style="font-size:16px;margin-top:26px">Option B — API token <span class="note" style="font-weight:400">(CLI / curl / scripts)</span></h1>
  <div class="note">${ctx.email ? `Grab your token from the <a href="/account">Account</a> page` : `<a href="/dashboard">Sign in</a>, then grab your token from the Account page`}, then pass it as the bearer:</div>
  <div class="tokenbox mono" style="margin-top:10px">claude mcp add --transport http brag-tracker ${esc(mcpUrl)} \\<br>&nbsp;&nbsp;--scope user --header "Authorization: Bearer &lt;your API token&gt;"</div>
</div>
<script>
async function copyUrl(){
  await navigator.clipboard.writeText(document.getElementById('mcpUrl').textContent);
  document.getElementById('copied').textContent='copied ✓';
}
</script>`,
  );
}

// Public installation guide. It lives in the hosted Worker so the source
// repository can remain private while the self-hosting path stays discoverable.
export function selfHostPage(ctx: Ctx): string {
  const publicNav = ctx.email
    ? `<a href="/dashboard">dashboard</a><a href="/auth/logout">sign out</a>`
    : `<a href="/">home</a><a href="/connect">connect</a><a href="/auth/google">sign in</a>`;
  return page(
    "brag-tracker · self-host",
    `<header class="top"><div class="in">
      <a href="/" class="brand mono" style="text-decoration:none;color:inherit">brag<span class="tick">·</span>tracker</a>
      <span class="sp"></span>
      <nav class="links">${publicNav}${THEME_CONTROL}</nav>
    </div></header>
<section class="lx-hero"><div class="wrap">
  <div class="ey">// self-host</div>
  <h1>Keep the whole stack on your machine.</h1>
  <div class="sub">Run Bragger with a local SQLite database and an offline-first MCP server. Your entries, credentials, and backups stay under your control.</div>

  <div class="docs-grid">
    <section class="docs-card">
      <div class="section-tag">01 // install</div>
      <h2>Start the published container</h2>
      <p>Docker is the quickest path. The image includes the local dashboard, SQLite storage, MCP endpoint, review queue, and theme switcher.</p>
      <pre class="codeblock">docker pull ghcr.io/akhileshthykkat/bragger:latest
docker volume create bragger_data
docker run -d --name bragger --restart unless-stopped -p 127.0.0.1:8787:8787 -v bragger_data:/data ghcr.io/akhileshthykkat/bragger:latest</pre>
      <div class="docs-note">Keep the port bound to loopback unless you put the service behind an authenticated reverse proxy.</div>
    </section>

    <section class="docs-card">
      <div class="section-tag">02 // first run</div>
      <h2>Create your local owner</h2>
      <p>Open the setup page once. The first owner receives the bearer token exactly once.</p>
      <pre class="codeblock">open http://127.0.0.1:8787/setup
curl http://127.0.0.1:8787/health</pre>
      <div class="docs-note">The persistent database lives in the <span class="mono">bragger_data</span> Docker volume.</div>
    </section>

    <section class="docs-card">
      <div class="section-tag">03 // connect</div>
      <h2>Point your agent at MCP</h2>
      <p>Use the token from setup to connect Claude Code, Cursor, VS Code, or another MCP client.</p>
      <pre class="codeblock">claude mcp add --transport http bragger http://127.0.0.1:8787/mcp --scope user --header "Authorization: Bearer &lt;your token&gt;"</pre>
      <div class="docs-note"><a href="/connect">See client-specific connection examples →</a></div>
    </section>

    <section class="docs-card">
      <div class="section-tag">04 // operate</div>
      <h2>Back up and upgrade safely</h2>
      <ul>
        <li>Keep the <span class="mono">bragger_data</span> volume in your normal backup system.</li>
        <li>Pin a version tag for repeatable upgrades instead of using <span class="mono">latest</span>.</li>
        <li>Run the service offline by default; outbound network access is not required.</li>
        <li>Export your data before upgrades and keep a tested restore path.</li>
      </ul>
      <div class="docs-note">For Cloudflare Worker + D1, use a separate Worker name, database, and site URL from the hosted deployment.</div>
    </section>
  </div>

  <div class="panel" style="margin-top:22px">
    <div class="section-tag">// choose your deployment</div>
    <h2 style="font-size:20px;margin-bottom:8px">Local Docker is the default.</h2>
    <div class="note">Your self-hosted instance keeps the same MCP workflow while making storage and runtime ownership explicit.</div>
  </div>
</div></section>`,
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
    ? `<a href="/dashboard">dashboard</a><a href="/self-host">self-host</a><a href="/auth/logout">sign out</a>`
    : `<a href="#loop">how</a><a href="/self-host">self-host</a><a href="/auth/google">sign in</a>`;
  const primaryCta = signedIn
    ? `<a class="btn primary btn-lg" href="/dashboard">open dashboard</a>`
    : `<a class="btn primary btn-lg" href="/auth/google">sign in with Google</a>`;
  return page(
    "brag-tracker · proof of work, on autopilot",
    `<header class="top"><div class="in">
      <span class="brand mono">brag<span class="tick">·</span>tracker</span>
      <span class="sp"></span>
      <nav class="links">${navRight}${THEME_CONTROL}</nav>
    </div></header>

    <section class="lx-hero"><div class="wrap lx-grid">
      <div>
        <div class="ey">// proof of work, on autopilot</div>
        <h1 class="lx-h1">Your wins, written<br>down as they happen.</h1>
        <p class="tagline">You ship all year and forget most of it by review season. brag-tracker lets Claude Code record each win the moment it lands, then hands it back as résumé-ready lines. You never write a status update again.</p>
        <div class="cta-row">${primaryCta}<a class="btn btn-lg" href="#loop">see the loop</a></div>
        <div class="lx-trust mono">google sign-in · private per user · export anytime</div>
      </div>
      <div>
        <div class="card lx-card"><div id="lxBody" class="lx-cardbody">
          <h2>Zero-downtime schema migration <span class="pill shipped">shipped</span></h2>
          <div class="meta">2026-05-12 · Payments</div>
          <div class="field">Moved a 40M-row table to a new schema behind a dual-write toggle, with no downtime.</div>
          <div class="field"><b>impact</b> Cut read latency about 35% and unblocked the new billing flow.</div>
          <div class="field"><span class="tag">Postgres</span><span class="tag">Migrations</span><span class="tag">Backfills</span></div>
        </div></div>
        <div class="lx-caption mono">// sample entries, the way Claude logs them</div>
      </div>
      <script>
        var S=[
          {t:'Zero-downtime schema migration',st:'shipped',d:'2026-05-12',p:'Payments',s:'Moved a 40M-row table to a new schema behind a dual-write toggle, with no downtime.',i:'Cut read latency about 35% and unblocked the new billing flow.',g:['Postgres','Migrations','Backfills']},
          {t:'Realtime presence in the editor',st:'in-progress',d:'2026-06-03',p:'Editor',s:'Added live cursors and presence over WebSockets with a room per document.',i:'Multiplayer editing now feels instant for dozens of concurrent users.',g:['WebSockets','Durable Objects','CRDT']},
          {t:'Halved the CI pipeline',st:'shipped',d:'2026-04-21',p:'Platform',s:'Parallelized the test suite and cached dependencies across jobs.',i:'Dropped CI from 18 to 8 minutes, faster merges for the whole team.',g:['CI/CD','Caching','DX']},
          {t:'Realtime fraud scoring',st:'prototype',d:'2026-07-01',p:'Risk',s:'Built a streaming feature pipeline that scores each transaction as it lands.',i:'Caught three times more fraud in a shadow test with no added latency.',g:['Python','Streaming','ML']}
        ];
        (function(){
          var el=document.getElementById('lxBody');
          if(!el)return;
          function render(x){
            var tags=x.g.map(function(v){return '<span class="tag">'+v+'</span>';}).join('');
            return '<h2>'+x.t+' <span class="pill '+x.st+'">'+x.st+'</span></h2>'+
              '<div class="meta">'+x.d+' · '+x.p+'</div>'+
              '<div class="field">'+x.s+'</div>'+
              '<div class="field"><b>impact</b> '+x.i+'</div>'+
              '<div class="field">'+tags+'</div>';
          }
          if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
          var i=0;
          setInterval(function(){
            el.style.opacity='0';
            setTimeout(function(){i=(i+1)%S.length;el.innerHTML=render(S[i]);el.style.opacity='1';},380);
          },3600);
        })();
      </script>
    </div></section>

    <section class="band" id="loop"><div class="wrap">
      <div class="section-tag">// the loop</div>
      <h2>Set it up once. Then it runs itself.</h2>
      <div class="lx-loop">
        <div class="lx-step"><span class="ln">01</span><h3>Connect</h3><p>Add the MCP server to Claude Code with your token. One command.</p></div>
        <div class="lx-arrow mono">→</div>
        <div class="lx-step"><span class="ln">02</span><h3>Just work</h3><p>Claude logs each achievement as you ship it. Nothing typed by hand.</p></div>
        <div class="lx-arrow mono">→</div>
        <div class="lx-step"><span class="ln">03</span><h3>Export</h3><p>Pull résumé bullets or a LinkedIn post whenever you need them.</p></div>
      </div>
    </div></section>

    <section class="band"><div class="wrap">
      <div class="section-tag">// raw work to résumé</div>
      <h2>It writes the polished version for you.</h2>
      <div class="lx-ba">
        <div class="lx-bacol"><div class="lx-bah mono">what you actually did</div><div class="lx-raw mono">git commit -m "add idempotency keys + retry backoff to payment webhooks"</div></div>
        <div class="lx-baarrow mono">→</div>
        <div class="lx-bacol"><div class="lx-bah mono">what lands on your résumé</div><div class="field" style="margin:0">Hardened the payment webhook pipeline with idempotency keys and bounded retries, removing duplicate charges when providers retry.</div></div>
      </div>
    </div></section>

    <section class="band"><div class="wrap">
      <div class="section-tag">// why it sticks</div>
      <h2>Built to actually get used.</h2>
      <ul class="feat">
        <li>Zero manual logging<span>The model writes each entry as work completes. The step that always got skipped is gone.</span></li>
        <li>Private per user<span>Every achievement is scoped to your account. Nobody sees anyone else's.</span></li>
        <li>Résumé and LinkedIn export<span>Copy ready-to-paste bullets or a narrative post in one click.</span></li>
        <li>Sanitized by design<span>Entries stay generalized, showing skill without leaking proprietary internals.</span></li>
        <li>Google sign-in<span>Session identity is a signed cookie, so it cannot be forged.</span></li>
        <li>Your token, your control<span>Rotate your MCP token any time from the account page.</span></li>
      </ul>
    </div></section>

    <section class="lx-cta"><div class="wrap" style="text-align:center">
      <h2>Stop losing your own work.</h2>
      <p style="margin:6px auto 0">Sign in and let Claude Code keep the record for you.</p>
      <div style="margin-top:22px;display:flex;justify-content:center;gap:10px;flex-wrap:wrap">${primaryCta}<a class="btn btn-lg" href="/self-host">run it yourself</a></div>
      <div class="docs-note" style="margin-top:14px"><a href="/self-host">Want to keep your data on your own machine? Read the self-hosting guide →</a></div>
    </div></section>

    <footer class="foot"><div class="in">
      <span>brag<span class="tick" style="color:var(--amber)">·</span>tracker</span>
      <a href="/self-host">self-host</a>
      <a href="/connect">connect</a>
      <span class="sp"></span>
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

// Shared centered notice used by the 404 / 500 pages. Kept nav-free: an errored or unknown
// route may hit an unauthenticated visitor, and there's nothing to navigate anyway.
function noticePage(title: string, code: string, heading: string, note: string): string {
  return page(
    title,
    `<div class="authwrap"><div class="authcard">
      <div class="brand mono" style="font-size:20px">brag<span class="tick">·</span>tracker</div>
      <div class="authline mono"><span class="c-comment">// ${esc(code)}</span></div>
      <h1>${esc(heading)}</h1>
      <div class="note">${esc(note)}</div>
      <div class="note" style="margin-top:16px"><a href="/">back to home</a></div>
    </div></div>`,
  );
}

export function notFoundPage(): string {
  return noticePage("brag-tracker · not found", "404", "Page not found", "That page doesn't exist here.");
}

export function serverErrorPage(): string {
  return noticePage(
    "brag-tracker · error",
    "500",
    "Something went wrong",
    "An unexpected error occurred on our side. Try again in a moment.",
  );
}
