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

/* tables */
table{width:100%;border-collapse:collapse;font-size:13px;margin-top:12px}
th,td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--line)}
th{font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--dim)}

/* landing */
.top{border-bottom:1px solid var(--line)}
.top .in{max-width:960px;margin:0 auto;padding:16px 20px;display:flex;align-items:center;gap:16px}
.top .sp{flex:1}
.top .links{display:flex;gap:16px;align-items:center;font-family:'SFMono-Regular',Consolas,monospace;font-size:13px}
.top .links a{color:var(--dim)}
.top .links a:hover{color:var(--amber);text-decoration:none}
.btn-lg{padding:12px 20px;font-size:14px}
.section-tag{font-family:'SFMono-Regular',Consolas,monospace;font-size:12px;color:var(--amber-2);margin-bottom:8px}
/* landing */
.lx-hero{padding:58px 0 46px}
.docs-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:22px}.docs-card{border:1px solid var(--line);padding:20px;background:color-mix(in srgb,var(--panel) 42%,transparent)}.docs-card h2{font-size:17px;margin-bottom:7px}.docs-card p,.docs-card li{font-size:13.5px;color:var(--dim)}.docs-card ol,.docs-card ul{padding-left:20px;margin-top:10px}.docs-card li+li{margin-top:7px}.codeblock{display:block;overflow:auto;margin-top:12px;padding:14px;background:var(--bg);border:1px solid var(--line);color:var(--text);font:12px/1.65 'SFMono-Regular',Consolas,monospace;white-space:pre}.docs-note{font-size:12px;color:var(--dim);margin-top:12px}.docs-note a{text-decoration:underline;text-underline-offset:3px}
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
@media(max-width:700px){.nav .in{padding:13px 18px;flex-wrap:wrap;gap:12px}.nav .links{order:3;overflow:auto;width:100%;gap:18px;padding-top:10px;border-top:1px solid var(--line);font-size:11px}.wrap{padding:38px 18px 64px}.card{padding:24px 0}.card:hover{padding-left:8px}.card::before{display:none}.card-index{position:static;display:inline-block;margin-bottom:10px;font-size:1rem}.stats{margin-top:36px}.stat{padding-right:18px;margin-right:18px}.tools .grow{display:none}.tools .btn{flex:1}.docs-grid{grid-template-columns:1fr}.editrow{grid-template-columns:1fr}.theme-floating{right:14px;bottom:14px}}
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

// Design system v2 (claude.ai/design "Bragger Landing v2"): paper/ink/rust tokens copied verbatim
// from the DS tokens/*.css, its React components (SiteHeader, Kicker, Button, SiteFooter) ported to
// plain classes since the worker renders strings. Light-only, like the design.
const DS_STYLE = `
:root{--paper-0:#fffdf8;--paper-1:#faf7f0;--paper-2:#f3eee3;--paper-3:#ebe4d5;--rule-1:#e4dccb;--rule-2:#cfc4ae;--ink-1:#1d1a16;--ink-2:#4a443b;--ink-3:#6f675b;--ink-4:#9a917f;--rust-1:#f4e2d7;--rust-2:#e2b49a;--rust-3:#b4441f;--rust-4:#8f3417;--green-3:#2f6b3f;--green-1:#e1ecdf;--red-3:#9b2c2c;--red-1:#f3dcd8;
--surface-page:var(--paper-1);--surface-raised:var(--paper-0);--surface-sunken:var(--paper-2);--surface-hover:var(--paper-2);--surface-inverse:var(--ink-1);--text-strong:var(--ink-1);--text-body:var(--ink-2);--text-muted:var(--ink-3);--text-faint:var(--ink-4);--text-link:var(--ink-1);--text-link-hover:var(--rust-3);--border-subtle:var(--rule-1);--border-strong:var(--rule-2);--accent:var(--rust-3);--accent-hover:var(--rust-4);--accent-soft:var(--rust-1);--focus-ring:var(--rust-3);--status-success:var(--green-3);--status-success-bg:var(--green-1);--status-danger:var(--red-3);--status-danger-bg:var(--red-1);
--font-serif:"Newsreader",Georgia,"Times New Roman",serif;--font-sans:"Geist",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;--font-mono:"IBM Plex Mono",ui-monospace,"SFMono-Regular",Menlo,monospace;--font-display:var(--font-serif);--font-reading:var(--font-serif);--font-ui:var(--font-sans);
--fs-lead:21px;--fs-reading:19px;--fs-body:16px;--fs-ui:15px;--fs-small:13px;--fs-label:12px;--lh-body:1.55;--ls-heading:-0.01em;--ls-label:0.08em;
--container-page:1120px;--gutter:24px;--space-9:96px;--radius-1:2px;--radius-2:4px;
--ease-out:cubic-bezier(.2,.7,.2,1);--dur-base:180ms;--dur-slow:320ms;--focus-outline:2px solid var(--focus-ring);--focus-offset:2px;color-scheme:light}
/* page tint from the design's helmet override */
:root{--paper-1:#f3eee3;--paper-2:#ebe4d5}
html{scroll-behavior:smooth;background:var(--surface-page);color:var(--text-body);font-family:var(--font-ui);font-size:var(--fs-body);line-height:var(--lh-body);-webkit-font-smoothing:antialiased}
body{margin:0;min-height:100vh;background:var(--surface-page)}
a{color:var(--text-link);text-decoration:underline;text-decoration-color:var(--border-strong);text-underline-offset:3px;text-decoration-thickness:1px}
a:hover{color:var(--text-link-hover);text-decoration-color:currentColor}
::selection{background:var(--accent-soft);color:var(--ink-1)}
:focus-visible{outline:var(--focus-outline);outline-offset:var(--focus-offset)}
.ds-header{position:sticky;top:0;z-index:10;background:color-mix(in oklab,var(--paper-1) 88%,transparent);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border-bottom:1px solid var(--border-subtle)}
.ds-header .in{max-width:var(--container-page);margin:0 auto;padding:0 var(--gutter);min-height:60px;display:flex;align-items:center;gap:28px}
.ds-brand{font-family:var(--font-display);font-size:20px;color:var(--text-strong);text-decoration:none;letter-spacing:-0.01em;white-space:nowrap}
.ds-nav{display:flex;gap:20px;flex:1;flex-wrap:wrap}
.ds-nav a{font-size:14px;color:var(--text-muted);text-decoration:none;text-underline-offset:6px;text-decoration-color:var(--accent);text-decoration-thickness:2px}
.ds-nav a:hover{color:var(--text-strong)}.ds-nav a.on{color:var(--text-strong);text-decoration:underline}
.ds-kicker{display:flex;align-items:baseline;gap:10px;font-family:var(--font-mono);font-size:var(--fs-label);letter-spacing:var(--ls-label);text-transform:uppercase;color:var(--text-muted)}.ds-kicker.acc{color:var(--accent)}
.ds-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 16px;font:500 15px/1 var(--font-ui);letter-spacing:-0.005em;background:var(--ink-1);color:var(--paper-1);border:1px solid var(--ink-1);border-radius:var(--radius-2);text-decoration:none;cursor:pointer;white-space:nowrap;transition:background var(--dur-base) var(--ease-out),border-color var(--dur-base) var(--ease-out),color var(--dur-base) var(--ease-out)}
.ds-btn:hover{background:var(--accent);border-color:var(--accent);color:var(--paper-1)}.ds-btn:active{transform:translateY(1px)}
.ds-btn.sec{background:transparent;color:var(--ink-1);border-color:var(--border-strong)}.ds-btn.sec:hover{background:var(--surface-hover);border-color:var(--ink-1);color:var(--ink-1)}
.ds-btn.danger{background:transparent;color:var(--status-danger);border-color:color-mix(in oklab,var(--status-danger) 45%,var(--border-strong))}.ds-btn.danger:hover{background:var(--status-danger-bg);border-color:var(--status-danger);color:var(--status-danger)}
.ds-btn.sm{height:32px;padding:0 12px;font-size:13px}.ds-btn.lg{height:48px;padding:0 20px;font-size:16px}
.ds-btn .g{font-family:var(--font-mono);transition:transform var(--dur-base) var(--ease-out)}.ds-btn:hover .g{transform:translateX(2px)}
.ds-foot{border-top:1px solid var(--border-subtle);margin-top:var(--space-9)}
.ds-foot .in{max-width:var(--container-page);margin:0 auto;padding:28px var(--gutter) 40px;display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;font-family:var(--font-mono);font-size:12px;color:var(--text-muted)}
.ds-foot nav{display:flex;gap:16px}.ds-foot a{color:var(--text-muted)}
.ds-wrap{max-width:var(--container-page);margin:0 auto;padding:0 var(--gutter)}
.ds-h2{margin:0;font-family:var(--font-display);font-weight:400;font-size:clamp(38px,5.4vw,72px);line-height:1;letter-spacing:-0.03em;color:var(--text-strong)}
.ds-head{display:flex;flex-direction:column;gap:16px}
.ds-mono{font-family:var(--font-mono);font-size:var(--fs-small);color:var(--text-muted)}
`;

const DS_FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400;1,6..72,500&family=Geist:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">`;

interface DsLink {
  label: string;
  href: string;
}

function dsHeader(links: DsLink[], active: string, cta: string): string {
  const items = links
    .map((l) => `<a href="${esc(l.href)}"${l.label === active ? ' class="on" aria-current="page"' : ""}>${esc(l.label)}</a>`)
    .join("");
  return `<header class="ds-header"><div class="in">
    <a href="/" class="ds-brand">brag·tracker</a>
    <nav class="ds-nav">${items}</nav>
    ${cta}
  </div></header>`;
}

function dsFooter(): string {
  return `<footer class="ds-foot"><div class="in">
    <span>brag·tracker</span>
    <nav><a href="/self-host">self-host</a><a href="/connect">connect</a></nav>
  </div></footer>`;
}

function dsPage(title: string, inner: string, extraStyle = ""): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>${DS_FONTS}<style>${DS_STYLE}${extraStyle}</style></head><body>${inner}</body></html>`;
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
      <td class="m">${u.id}</td>
      <td>${esc(u.name)}</td>
      <td class="m">${esc(u.email)}</td>
      <td><span class="st ${u.blocked ? "off" : "ok"}">${u.blocked ? "blocked" : "active"}</span></td>
      <td><div class="acts">
        ${
          u.blocked
            ? `<button class="ds-btn sec sm" onclick="act(${u.id},'unblock')">unblock</button>`
            : `<button class="ds-btn sec sm" onclick="act(${u.id},'block')">block</button>`
        }
        <button class="ds-btn danger sm" data-email="${esc(u.email)}" onclick="del(${u.id},this.dataset.email)">delete</button>
      </div></td>
    </tr>`,
    )
    .join("");
  const links: DsLink[] = [
    { label: "achievements", href: "/dashboard" },
    { label: "not work", href: "/personal" },
    { label: "connect", href: "/connect" },
    { label: "self-host", href: "/self-host" },
    { label: "account", href: "/account" },
    { label: "admin", href: "/admin" },
  ];
  const signOut = `<a class="ds-btn sec sm" href="/auth/logout">sign out</a>`;

  return dsPage(
    "brag-tracker · admin",
    `${dsHeader(links, "admin", signOut)}
<main class="ds-wrap" style="padding-top:72px">
  <div class="ds-head">
    <span class="ds-kicker acc">// admin</span>
    <h1 class="ds-h2">Users</h1>
    <p style="margin:0;font-family:var(--font-reading);font-size:var(--fs-lead);color:var(--text-body)">Block keeps them out; delete purges the account and every achievement.</p>
  </div>
  <div class="tw">
    <table>
      <thead><tr><th>id</th><th>name</th><th>email</th><th>status</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>
  <p class="ds-mono" style="margin-top:14px">${users.length} ${users.length === 1 ? "user" : "users"} · signed in as ${esc(ctx.email ?? "")}</p>
</main>
${dsFooter()}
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
    `.tw{overflow-x:auto;margin-top:40px}
table{width:100%;border-collapse:collapse;font-size:var(--fs-ui)}
th{text-align:left;padding:12px 10px;border-bottom:1px solid var(--ink-1);font:400 var(--fs-label) var(--font-mono);letter-spacing:var(--ls-label);text-transform:uppercase;color:var(--text-muted)}
td{padding:14px 10px;border-bottom:1px solid var(--border-subtle);color:var(--text-body);vertical-align:middle}
tbody tr{transition:background var(--dur-base) var(--ease-out)}tbody tr:hover{background:var(--surface-hover)}
td.m{font-family:var(--font-mono);font-size:var(--fs-small)}
tr.blocked td{opacity:.55}tr.blocked td:last-child{opacity:1}
.st{font:var(--fs-label) var(--font-mono);padding:3px 8px;border-radius:var(--radius-1);text-transform:uppercase;letter-spacing:var(--ls-label)}
.st.ok{color:var(--status-success);background:var(--status-success-bg)}.st.off{color:var(--status-danger);background:var(--status-danger-bg)}
.acts{display:flex;gap:8px;justify-content:flex-end}`,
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
const LANDING_ENTRIES = [
  { date: "2026-02-03", area: "Platform", title: "Cut CI time from 22 to 9 minutes" },
  { date: "2026-03-18", area: "Payments", title: "Idempotency keys on payment webhooks" },
  { date: "2026-05-12", area: "Payments", title: "Zero-downtime schema migration shipped" },
  { date: "2026-07-29", area: "Search", title: "Moved indexing onto a background queue" },
  { date: "2026-09-10", area: "Team", title: "Onboarded two backend engineers" },
  { date: "2026-11-21", area: "Reliability", title: "Wrote the checkout incident runbook" },
];
const LANDING_LOOP = [
  { n: "01", title: "Connect", body: "Add the MCP server to Claude Code with your token. One command." },
  { n: "02", title: "Just work", body: "Claude logs each achievement as you ship it. Nothing typed by hand." },
  { n: "03", title: "Export", body: "Pull résumé bullets or a LinkedIn post whenever you need them." },
];
const LANDING_FEATURES = [
  { title: "Zero manual logging", body: "The model writes each entry as work completes. The step that always got skipped is gone." },
  { title: "Private per user", body: "Every achievement is scoped to your account. Nobody sees anyone else's." },
  { title: "Résumé and LinkedIn export", body: "Copy ready-to-paste bullets or a narrative post in one click." },
  { title: "Sanitized by design", body: "Entries stay generalized, showing skill without leaking proprietary internals." },
  { title: "Google sign-in", body: "Session identity is a signed cookie, so it cannot be forged." },
  { title: "Your token, your control", body: "Rotate your MCP token any time from the account page." },
];

const LANDING_STYLE = `
.lv-hero{padding-top:72px;padding-bottom:96px;display:flex;flex-direction:column;gap:56px}
.lv-h1{margin:0;font-family:var(--font-display);font-weight:400;font-size:clamp(52px,8.6vw,124px);line-height:.96;letter-spacing:-0.035em;color:var(--text-strong);text-wrap:balance}
.lv-h1 em{font-style:italic;color:var(--accent)}
.lv-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr));gap:48px;align-items:start}
.lv-col{display:flex;flex-direction:column;gap:14px}
.lv-colhead{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.lv-meta{font-family:var(--font-mono);font-size:var(--fs-label);color:var(--text-muted)}
.lv-paper{background:var(--paper-0);border:1px solid var(--border-strong);border-radius:var(--radius-1);padding:28px 28px 20px;display:flex;flex-direction:column;gap:18px;min-height:470px;box-sizing:border-box}
.lv-paper h2{margin:0;font-family:var(--font-display);font-weight:400;font-size:32px;line-height:1.15;letter-spacing:var(--ls-heading);color:var(--text-strong)}
.lv-lines{flex:1;min-height:250px;background-image:repeating-linear-gradient(to bottom,transparent 0,transparent 39px,var(--rule-1) 39px,var(--rule-1) 40px);font-family:var(--font-reading);font-style:italic;font-size:22px;line-height:40px;color:var(--ink-3)}
.lv-caret{display:inline-block;width:2px;height:24px;vertical-align:-4px;margin-left:2px;background:var(--ink-1)}
.lv-paperfoot{display:flex;justify-content:space-between;border-top:1px solid var(--border-subtle);padding-top:12px}
.lv-log{list-style:none;margin:0;padding:0;border-top:1px solid var(--ink-1);min-height:470px}
.lv-log li{display:grid;grid-template-columns:108px minmax(0,1fr);gap:16px;padding:16px 10px;border-bottom:1px solid var(--border-subtle);transition:background var(--dur-slow) var(--ease-out)}
.lv-log li.fresh{background:var(--accent-soft)}.lv-log li[hidden]{display:none}
.lv-log .d{font-family:var(--font-mono);font-size:var(--fs-small);color:var(--text-muted);line-height:26px}
.lv-log .t{display:block;font-family:var(--font-display);font-size:21px;line-height:26px;color:var(--text-strong)}
.lv-pitch{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr));gap:32px 48px;align-items:end;border-top:1px solid var(--border-strong);padding-top:40px}
.lv-pitch p{margin:0;font-family:var(--font-reading);font-size:var(--fs-lead);line-height:var(--lh-body);color:var(--text-body);text-wrap:pretty}
.lv-ctas{display:flex;gap:12px;flex-wrap:wrap}
.lv-sec{padding-bottom:112px}
.lv-loop{list-style:none;margin:24px 0 0;padding:0;border-bottom:1px solid var(--border-strong)}
.lv-loop li{border-top:1px solid var(--border-strong);display:grid;grid-template-columns:minmax(0,160px) minmax(0,1fr) minmax(0,1.4fr);gap:8px 32px;align-items:baseline;padding:28px 0}
.lv-loop .n{font-family:var(--font-display);font-style:italic;font-size:88px;line-height:.85;letter-spacing:-0.04em;color:var(--accent)}
.lv-loop h3{margin:0;font-family:var(--font-display);font-weight:400;font-size:32px;color:var(--text-strong)}
.lv-loop p,.lv-feat span{margin:0;line-height:var(--lh-body);color:var(--text-body)}
.lv-loop p{font-family:var(--font-reading);font-size:var(--fs-reading)}
.lv-ba{display:flex;flex-direction:column;gap:28px;max-width:960px;margin-top:48px}
.lv-ba code{font-family:var(--font-mono);font-size:clamp(16px,1.8vw,22px);line-height:1.6;color:var(--ink-3);word-break:break-word}
.lv-ba .out{display:flex;flex-direction:column;gap:10px;border-top:1px solid var(--ink-1);padding-top:20px}
.lv-ba .out p{margin:0;font-family:var(--font-reading);font-style:italic;font-size:clamp(28px,3.6vw,46px);line-height:1.2;letter-spacing:-0.01em;color:var(--text-strong);text-wrap:pretty}
.lv-feat{list-style:none;margin:40px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));border-top:1px solid var(--border-strong);border-left:1px solid var(--border-subtle)}
.lv-feat li{border-right:1px solid var(--border-subtle);border-bottom:1px solid var(--border-subtle);padding:28px 24px 32px;display:flex;flex-direction:column;gap:10px;transition:background var(--dur-base) var(--ease-out)}
.lv-feat li:hover{background:var(--surface-hover)}
.lv-feat strong{font-family:var(--font-display);font-weight:400;font-size:24px;line-height:1.2;color:var(--text-strong)}
.lv-feat span{font-size:var(--fs-ui)}
.lv-inv{background:var(--surface-inverse)}
.lv-inv .ds-wrap{padding-top:96px;padding-bottom:96px;display:flex;flex-direction:column;gap:20px}
.lv-inv h2{margin:0;font-family:var(--font-display);font-weight:400;font-size:clamp(48px,8vw,112px);line-height:.98;letter-spacing:-0.035em;color:var(--paper-0);text-wrap:balance}
.lv-inv p{margin:0;font-family:var(--font-reading);font-size:var(--fs-lead);color:var(--paper-2)}
.lv-inv .b1,.lv-inv .b2{display:inline-flex;align-items:center;gap:8px;height:48px;padding:0 20px;border-radius:var(--radius-2);text-decoration:none;font-size:16px;font-weight:500;transition:background var(--dur-base) var(--ease-out),color var(--dur-base) var(--ease-out),border-color var(--dur-base) var(--ease-out)}
.lv-inv .b1{background:var(--paper-0);color:var(--ink-1)}.lv-inv .b1:hover{background:var(--accent);color:var(--paper-0)}
.lv-inv .b2{border:1px solid var(--ink-3);color:var(--paper-0)}.lv-inv .b2:hover{border-color:var(--paper-0);color:var(--paper-0)}
.lv-inv .note{margin-top:8px;width:fit-content;font-size:var(--fs-ui);color:var(--paper-2);text-decoration-color:var(--ink-3)}.lv-inv .note:hover{color:var(--rust-2)}
.lv-inv + .ds-foot{margin-top:0}
@media(max-width:700px){.lv-loop li{grid-template-columns:1fr}.lv-loop .n{font-size:64px}.lv-log li{grid-template-columns:1fr;gap:2px}}
`;

// Port of the design's DCLogic: types a vague self-review on the left while Claude's
// log fills in on the right. Server HTML is the finished state, so no-JS and
// reduced-motion visitors see all six entries.
const LANDING_SCRIPT = `<script>(function(){
if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
var P='I think I… worked on payments? There was a migration in spring. Maybe.',L=P.length;
var rows=[].slice.call(document.querySelectorAll('[data-entry]')),N=rows.length,STEP=22,CYCLE=N*STEP+70;
var typed=document.getElementById('lvTyped'),caret=document.getElementById('lvCaret'),words=document.getElementById('lvWords'),count=document.getElementById('lvCount');
if(!typed||!N)return;
var t=0;
function tick(){
  var tc=t%(L*3+50),n=tc<L*2?Math.floor(tc/2):tc<L*2+30?L:tc<L*3+30?L-(tc-L*2-30):0;
  var s=P.slice(0,Math.max(0,n)).trim();
  typed.textContent=P.slice(0,Math.max(0,n));
  words.textContent=s?s.split(/\\s+/).length:0;
  caret.style.opacity=Math.floor(t/7)%2;
  var ec=t%CYCLE,c=Math.min(N,Math.floor(ec/STEP)+1),fresh=ec%STEP<10&&ec<N*STEP;
  count.textContent=c;
  rows.forEach(function(r,i){r.hidden=i>=c;r.classList.toggle('fresh',i===c-1&&fresh);});
  t++;
}
tick();setInterval(tick,70);
})();</script>`;

export function landingPage(signedIn = false): string {
  const links: DsLink[] = signedIn
    ? [{ label: "dashboard", href: "/dashboard" }, { label: "self-host", href: "/self-host" }, { label: "sign out", href: "/auth/logout" }]
    : [{ label: "how", href: "#loop" }, { label: "self-host", href: "/self-host" }];
  const headerCta = signedIn
    ? `<a class="ds-btn sec sm" href="/dashboard">dashboard</a>`
    : `<a class="ds-btn sec sm" href="/auth/google">sign in</a>`;
  const primary = signedIn
    ? { label: "open dashboard", href: "/dashboard" }
    : { label: "sign in with Google", href: "/auth/google" };
  const entries = LANDING_ENTRIES.map(
    (e) => `<li data-entry><span class="d">${e.date}</span><div><span class="t">${esc(e.title)}</span><span class="lv-meta">${esc(e.area)} · logged by Claude</span></div></li>`,
  ).join("");
  const loop = LANDING_LOOP.map(
    (s) => `<li><span class="n">${s.n}</span><h3>${esc(s.title)}</h3><p>${esc(s.body)}</p></li>`,
  ).join("");
  const features = LANDING_FEATURES.map((f) => `<li><strong>${esc(f.title)}</strong><span>${esc(f.body)}</span></li>`).join("");

  return dsPage(
    "brag-tracker · proof of work, on autopilot",
    `${dsHeader(links, "", headerCta)}
<main>
<section class="ds-wrap lv-hero">
  <div class="ds-head" style="gap:24px">
    <span class="ds-kicker acc">// proof of work, on autopilot</span>
    <h1 class="lv-h1">Your wins, written <em>down as they happen.</em></h1>
  </div>
  <div class="lv-two">
    <div class="lv-col">
      <div class="lv-colhead"><span class="ds-kicker">Without it · review season</span><span class="lv-meta" style="color:var(--text-faint)">due Friday</span></div>
      <div class="lv-paper">
        <span class="ds-mono">Self-review · FY 2026 · question 1 of 1</span>
        <h2>What did you accomplish this year?</h2>
        <div class="lv-lines"><span id="lvTyped"></span><span id="lvCaret" class="lv-caret"></span></div>
        <div class="lv-paperfoot lv-meta"><span><span id="lvWords">0</span> words</span><span>draft · not saved</span></div>
      </div>
    </div>
    <div class="lv-col">
      <div class="lv-colhead"><span class="ds-kicker acc">With brag-tracker</span><span class="lv-meta"><span id="lvCount">${LANDING_ENTRIES.length}</span> entries logged</span></div>
      <ol class="lv-log">${entries}</ol>
      <span class="ds-mono">// sample entries, the way Claude logs them</span>
    </div>
  </div>
  <div class="lv-pitch">
    <p>You ship all year and forget most of it by review season. brag-tracker lets Claude Code record each win the moment it lands, then hands it back as résumé-ready lines. You never write a status update again.</p>
    <div class="lv-col">
      <div class="lv-ctas"><a class="ds-btn lg" href="${primary.href}">${primary.label} <span class="g" aria-hidden="true">→</span></a><a class="ds-btn sec lg" href="#loop">see the loop</a></div>
      <span class="ds-mono">google sign-in · private per user · export anytime</span>
    </div>
  </div>
</section>

<section id="loop" class="ds-wrap lv-sec" style="scroll-margin-top:80px">
  <div class="ds-head"><span class="ds-kicker">// the loop</span><h2 class="ds-h2">Set it up once. Then it runs itself.</h2></div>
  <ol class="lv-loop">${loop}</ol>
</section>

<section class="ds-wrap lv-sec">
  <div class="ds-head"><span class="ds-kicker">// raw work to résumé</span><h2 class="ds-h2">It writes the polished version for you.</h2></div>
  <div class="lv-ba">
    <div class="lv-col" style="gap:10px"><span class="ds-mono">what you actually did</span><code>git commit -m "add idempotency keys + retry backoff to payment webhooks"</code></div>
    <span aria-hidden="true" style="font-family:var(--font-mono);font-size:40px;line-height:1;color:var(--accent)">↓</span>
    <div class="out"><span class="ds-mono" style="color:var(--accent)">what lands on your résumé</span><p>Hardened the payment webhook pipeline with idempotency keys and bounded retries, removing duplicate charges when providers retry.</p></div>
  </div>
</section>

<section class="ds-wrap lv-sec">
  <div class="ds-head"><span class="ds-kicker">// why it sticks</span><h2 class="ds-h2">Built to actually get used.</h2></div>
  <ul class="lv-feat">${features}</ul>
</section>

<section class="lv-inv"><div class="ds-wrap">
  <h2>Stop losing your own work.</h2>
  <p>Sign in and let Claude Code keep the record for you.</p>
  <div class="lv-ctas" style="margin-top:8px"><a class="b1" href="${primary.href}">${primary.label} <span style="font-family:var(--font-mono)">→</span></a><a class="b2" href="/self-host">run it yourself</a></div>
  <a class="note" href="/self-host">Want to keep your data on your own machine? Read the self-hosting guide →</a>
</div></section>
</main>
${dsFooter()}
${LANDING_SCRIPT}`,
    LANDING_STYLE,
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
