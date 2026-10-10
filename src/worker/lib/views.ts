import type { Achievement, User } from "../types";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Design system v2 (claude.ai/design "Bragger" project): paper/ink/rust tokens copied verbatim
// from the DS tokens/*.css, its React components (SiteHeader, Kicker, Button, SiteFooter) ported to
// plain classes since the worker renders strings. Light-only, like the design.
const STYLE = `
:root{--paper-0:#fffdf8;--paper-1:#faf7f0;--paper-2:#f3eee3;--paper-3:#ebe4d5;--rule-1:#e4dccb;--rule-2:#cfc4ae;--ink-1:#1d1a16;--ink-2:#4a443b;--ink-3:#6f675b;--ink-4:#9a917f;--rust-1:#f4e2d7;--rust-2:#e2b49a;--rust-3:#b4441f;--rust-4:#8f3417;--green-3:#2f6b3f;--green-1:#e1ecdf;--red-3:#9b2c2c;--red-1:#f3dcd8;--blue-3:#2d5a8a;--blue-1:#dde7f1;
--surface-page:var(--paper-1);--surface-raised:var(--paper-0);--surface-sunken:var(--paper-2);--surface-hover:var(--paper-2);--surface-inverse:var(--ink-1);--text-strong:var(--ink-1);--text-body:var(--ink-2);--text-muted:var(--ink-3);--text-faint:var(--ink-4);--text-link:var(--ink-1);--text-link-hover:var(--rust-3);--border-subtle:var(--rule-1);--border-strong:var(--rule-2);--accent:var(--rust-3);--accent-hover:var(--rust-4);--accent-soft:var(--rust-1);--focus-ring:var(--rust-3);--status-success:var(--green-3);--status-success-bg:var(--green-1);--status-danger:var(--red-3);--status-danger-bg:var(--red-1);--status-info:var(--blue-3);--status-info-bg:var(--blue-1);
--font-serif:"Newsreader",Georgia,"Times New Roman",serif;--font-sans:"Geist",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;--font-mono:"IBM Plex Mono",ui-monospace,"SFMono-Regular",Menlo,monospace;--font-display:var(--font-serif);--font-reading:var(--font-serif);--font-ui:var(--font-sans);
--fs-lead:21px;--fs-reading:19px;--fs-body:16px;--fs-ui:15px;--fs-small:13px;--fs-label:12px;--lh-body:1.55;--lh-reading:1.7;--ls-heading:-0.01em;--ls-label:0.08em;--measure-reading:66ch;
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
button{font-family:inherit}

/* DS components: SiteHeader, Kicker, Button, SiteFooter */
.ds-header{position:sticky;top:0;z-index:10;background:color-mix(in oklab,var(--paper-1) 88%,transparent);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border-bottom:1px solid var(--border-subtle)}
.ds-header .in{max-width:var(--container-page);margin:0 auto;padding:0 var(--gutter);min-height:60px;display:flex;align-items:center;gap:28px}
.ds-brand{font-family:var(--font-display);font-size:20px;color:var(--text-strong);text-decoration:none;letter-spacing:-0.01em;white-space:nowrap}
.ds-nav{display:flex;gap:20px;flex:1;flex-wrap:wrap}
.ds-nav a{font-size:14px;color:var(--text-muted);text-decoration:none;text-underline-offset:6px;text-decoration-color:var(--accent);text-decoration-thickness:2px;white-space:nowrap}
.ds-nav a:hover{color:var(--text-strong)}.ds-nav a.on{color:var(--text-strong);text-decoration:underline}
.ds-kicker{display:flex;align-items:baseline;gap:10px;font-family:var(--font-mono);font-size:var(--fs-label);letter-spacing:var(--ls-label);text-transform:uppercase;color:var(--text-muted)}.ds-kicker.acc{color:var(--accent)}
.ds-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 16px;font:500 15px/1 var(--font-ui);letter-spacing:-0.005em;background:var(--ink-1);color:var(--paper-1);border:1px solid var(--ink-1);border-radius:var(--radius-2);text-decoration:none;cursor:pointer;white-space:nowrap;box-sizing:border-box;transition:background var(--dur-base) var(--ease-out),border-color var(--dur-base) var(--ease-out),color var(--dur-base) var(--ease-out)}
.ds-btn:hover{background:var(--accent);border-color:var(--accent);color:var(--paper-1)}.ds-btn:active{transform:translateY(1px)}
.ds-btn.sec{background:transparent;color:var(--ink-1);border-color:var(--border-strong)}.ds-btn.sec:hover{background:var(--surface-hover);border-color:var(--ink-1);color:var(--ink-1)}
.ds-btn.danger{background:transparent;color:var(--status-danger);border-color:color-mix(in oklab,var(--status-danger) 45%,var(--border-strong))}.ds-btn.danger:hover{background:var(--status-danger-bg);border-color:var(--status-danger);color:var(--status-danger)}
.ds-btn.sm{height:32px;padding:0 12px;font-size:13px}.ds-btn.lg{height:48px;padding:0 20px;font-size:16px}
.ds-btn .g{font-family:var(--font-mono);transition:transform var(--dur-base) var(--ease-out)}.ds-btn:hover .g{transform:translateX(2px)}
.ds-foot{border-top:1px solid var(--border-subtle);margin-top:var(--space-9)}
.ds-foot .in{max-width:var(--container-page);margin:0 auto;padding:28px var(--gutter) 40px;display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;font-family:var(--font-mono);font-size:12px;color:var(--text-muted)}
.ds-foot nav{display:flex;gap:16px}.ds-foot a{color:var(--text-muted)}

/* page scaffolding */
.ds-wrap{max-width:var(--container-page);margin:0 auto;padding:0 var(--gutter)}
.ds-head{display:flex;flex-direction:column;gap:16px}
.ds-h2{margin:0;font-family:var(--font-display);font-weight:400;font-size:clamp(38px,5.4vw,72px);line-height:1;letter-spacing:-0.03em;color:var(--text-strong)}
.ds-h2 em,.pg-h1 em{font-style:italic;color:var(--accent)}
.ds-mono{font-family:var(--font-mono);font-size:var(--fs-small);color:var(--text-muted)}
.pg{padding-top:80px;padding-bottom:96px;display:flex;flex-direction:column;gap:28px}
.pg-app{padding-top:72px}
.pg-h1{margin:0;font-family:var(--font-display);font-weight:400;font-size:clamp(52px,8.6vw,124px);line-height:.96;letter-spacing:-0.035em;color:var(--text-strong);text-wrap:balance}
.lead{margin:0;font-family:var(--font-reading);font-size:var(--fs-lead);line-height:var(--lh-body);color:var(--text-body);max-width:56ch;text-wrap:pretty}
.reading{margin:0;font-family:var(--font-reading);font-size:var(--fs-reading);line-height:var(--lh-reading);color:var(--text-body);max-width:var(--measure-reading);text-wrap:pretty}
.numrow{display:flex;align-items:baseline;gap:16px}
.n-big{font-family:var(--font-display);font-style:italic;font-size:88px;line-height:.85;letter-spacing:-0.04em;color:var(--accent)}
.pg-sec{padding-bottom:112px}
.note{margin:8px 0;font-size:var(--fs-ui);color:var(--text-body)}
.ok{color:var(--status-success)}.warn{color:var(--status-danger)}
.count{font-family:var(--font-mono);font-size:var(--fs-small);color:var(--text-muted)}

/* inverse band (landing CTA, connect option B, self-host deployment) */
.inv{background:var(--surface-inverse)}
.inv .ds-wrap{padding-top:96px;padding-bottom:96px;display:flex;flex-direction:column;gap:20px}
.inv h2{margin:0;font-family:var(--font-display);font-weight:400;font-size:clamp(48px,8vw,112px);line-height:.98;letter-spacing:-0.035em;color:var(--paper-0);text-wrap:balance}
.inv h2.ds-h2{font-size:clamp(38px,5.4vw,72px);line-height:1;letter-spacing:-0.03em}
.inv h2 em{font-style:italic;color:var(--paper-3)}
.inv p{margin:0;font-family:var(--font-reading);font-size:var(--fs-lead);line-height:var(--lh-body);color:var(--paper-2);max-width:58ch}
.inv .ds-kicker{color:var(--paper-3)}.inv .n-big,.inv .ds-kicker.acc{color:var(--rust-2)}
.inv a{color:var(--paper-0);text-decoration-color:var(--ink-3)}.inv a:hover{color:var(--rust-2)}
.inv pre{margin:12px 0 0;border-top:1px solid var(--ink-3);padding-top:24px;font:clamp(14px,1.5vw,18px)/1.8 var(--font-mono);color:var(--paper-1);white-space:pre-wrap;word-break:break-all}
.inv .b1,.inv .b2{display:inline-flex;align-items:center;gap:8px;height:48px;padding:0 20px;border-radius:var(--radius-2);text-decoration:none;font-size:16px;font-weight:500;transition:background var(--dur-base) var(--ease-out),color var(--dur-base) var(--ease-out),border-color var(--dur-base) var(--ease-out)}
.inv .b1{background:var(--paper-0);color:var(--ink-1)}.inv .b1:hover{background:var(--accent);color:var(--paper-0)}
.inv .b2{border:1px solid var(--ink-3);color:var(--paper-0)}.inv .b2:hover{border-color:var(--paper-0);color:var(--paper-0)}
.inv .note{margin-top:8px;width:fit-content;font-size:var(--fs-ui);color:var(--paper-2)}
.inv + .ds-foot{margin-top:0}

/* ruled rows (connect clients) and numbered steps (self-host) */
.rows{list-style:none;margin:0;padding:0;border-bottom:1px solid var(--border-strong)}
.rows li{display:grid;grid-template-columns:minmax(0,260px) minmax(0,1fr);gap:24px;border-top:1px solid var(--border-strong);padding:22px 8px;transition:background var(--dur-base) var(--ease-out)}
.rows li:hover{background:var(--surface-hover)}
.rows li.hd{border-top:0;padding:0 8px 12px;font-family:var(--font-mono);font-size:var(--fs-label);letter-spacing:var(--ls-label);text-transform:uppercase;color:var(--text-muted)}.rows li.hd:hover{background:none}
.rows .name{font-family:var(--font-display);font-size:24px;line-height:1.25;color:var(--text-strong)}
.rows .how{font-family:var(--font-mono);font-size:14px;line-height:1.8;color:var(--ink-2);word-break:break-word}
.steps{list-style:none;margin:0;padding:0;border-bottom:1px solid var(--border-strong)}
.steps>li{border-top:1px solid var(--border-strong);display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:24px 56px;padding:40px 0 48px}
.steps .l,.steps .r{display:flex;flex-direction:column;gap:14px;min-width:0}.steps .r{gap:16px;padding-top:8px}
.steps h2{margin:0;font-family:var(--font-display);font-weight:400;font-size:clamp(28px,3vw,36px);line-height:1.1;letter-spacing:var(--ls-heading);color:var(--text-strong)}
.steps .l p{margin:0;font-family:var(--font-reading);font-size:var(--fs-reading);line-height:var(--lh-body);color:var(--text-body);text-wrap:pretty}
.code{margin:0;background:var(--surface-inverse);border-radius:var(--radius-2);padding:22px 24px;font:14px/1.8 var(--font-mono);color:var(--paper-1);white-space:pre-wrap;word-break:break-all}
.steps .r p{margin:0;font-family:var(--font-mono);font-size:var(--fs-small);line-height:1.6;color:var(--text-muted)}
.bul{list-style:none;margin:0;padding:0;border-bottom:1px solid var(--border-subtle)}
.bul li{border-top:1px solid var(--border-subtle);padding:14px 0;display:grid;grid-template-columns:20px minmax(0,1fr);gap:8px;line-height:var(--lh-body);color:var(--text-body)}.bul li::before{content:"–";font-family:var(--font-mono);color:var(--accent)}
code{font-family:var(--font-mono);font-size:.92em}

/* dashboard: stats, filter bar, entries */
.stats{display:flex;flex-wrap:wrap;margin-top:24px;border-top:1px solid var(--ink-1);border-bottom:1px solid var(--border-strong)}
.stat{padding:20px 48px 20px 0;display:flex;flex-direction:column;gap:8px}
.stat .n{font-family:var(--font-display);font-size:56px;line-height:1;letter-spacing:-0.03em;color:var(--text-strong)}
.tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:16px 0;border-bottom:1px solid var(--border-subtle)}.tools .grow{flex:1}
input,select,textarea{font:inherit;font-size:var(--fs-ui);color:var(--text-strong);background:var(--surface-raised);border:1px solid var(--border-strong);border-radius:var(--radius-2);padding:0 12px;height:40px;box-sizing:border-box}
textarea{height:auto;width:100%;min-height:72px;padding:10px 12px;line-height:1.5;resize:vertical}
input:focus,select:focus,textarea:focus{border-color:var(--ink-1)}input::placeholder{color:var(--text-faint)}
.card{display:grid;grid-template-columns:120px minmax(0,1fr);gap:8px 24px;border-bottom:1px solid var(--border-strong);padding:28px 0 32px}
.card-side{display:flex;flex-direction:column;gap:6px;font-family:var(--font-mono);font-size:var(--fs-small);color:var(--text-muted);line-height:30px}
.card-index{color:var(--accent)}
.card h2{margin:0 0 6px;font-family:var(--font-display);font-weight:400;font-size:clamp(24px,2.4vw,30px);line-height:1.2;color:var(--text-strong);display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 12px}
.meta{font-family:var(--font-mono);font-size:var(--fs-label);color:var(--text-muted);margin-bottom:10px}
.field{margin:8px 0;max-width:72ch;font-family:var(--font-reading);font-size:var(--fs-reading);line-height:var(--lh-body);color:var(--text-body)}
.field b{font:400 var(--fs-label) var(--font-mono);letter-spacing:var(--ls-label);text-transform:uppercase;color:var(--text-muted);margin-right:6px}
.tag{display:inline-block;font-family:var(--font-mono);font-size:var(--fs-label);line-height:1.6;padding:2px 8px;border:1px solid var(--border-strong);border-radius:var(--radius-1);margin:4px 6px 0 0;color:var(--text-body)}
.pill{font:400 11px/1.6 var(--font-mono);letter-spacing:var(--ls-label);text-transform:uppercase;padding:2px 8px;border-radius:var(--radius-1);background:var(--surface-sunken);color:var(--text-muted);white-space:nowrap}
.pill.shipped{background:var(--status-success-bg);color:var(--status-success)}
.pill.in-progress,.pill.kind-personal{background:var(--accent-soft);color:var(--accent)}
.pill.prototype,.pill.kind-diary{background:var(--status-info-bg);color:var(--status-info)}
.cardactions{display:flex;gap:8px;margin-top:16px}
.empty{padding:56px 0;font-family:var(--font-reading);font-style:italic;font-size:var(--fs-lead);color:var(--text-muted)}

/* dialogs + edit form. margin:auto keeps showModal() dialogs centred. */
dialog{background:var(--surface-raised);color:var(--text-body);border:1px solid var(--border-strong);border-radius:var(--radius-2);max-width:680px;width:92%;padding:28px;margin:auto;box-sizing:border-box;box-shadow:0 1px 0 var(--rule-2),0 12px 32px -12px rgba(29,26,22,.28)}
dialog::backdrop{background:rgba(29,26,22,.45)}
dialog h2{margin:0 0 14px;font-family:var(--font-display);font-weight:400;font-size:28px;line-height:1.15;color:var(--text-strong)}
textarea.export{min-height:300px;font:13px/1.6 var(--font-mono)}
.dlgactions{display:flex;gap:8px;justify-content:flex-end;margin-top:20px}
.editform{display:flex;flex-direction:column;gap:14px}
.editform label{display:flex;flex-direction:column;gap:6px;font:400 var(--fs-label) var(--font-mono);letter-spacing:var(--ls-label);text-transform:uppercase;color:var(--text-muted)}
.editform .hint{text-transform:none;letter-spacing:0;color:var(--text-faint)}
.editform input,.editform select,.editform textarea{font-family:var(--font-ui);font-size:var(--fs-ui);text-transform:none;letter-spacing:0}
.editrow{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}
.editactions{display:flex;gap:8px;align-items:center;margin-top:4px}

/* account */
.kv{display:flex;flex-direction:column;gap:12px;border-top:1px solid var(--ink-1);padding-top:24px;max-width:720px}
.kv+.kv{margin-top:24px}
.kv h2{margin:0;font-family:var(--font-display);font-weight:400;font-size:32px;color:var(--text-strong)}
.tokenbox{font-family:var(--font-mono);font-size:var(--fs-ui);background:var(--surface-raised);border:1px solid var(--border-strong);border-radius:var(--radius-2);padding:14px 16px;word-break:break-all;color:var(--text-strong)}
.tokenbox.fresh{border-color:var(--accent);background:var(--accent-soft)}

/* centred card: sign-in, signed-out, blocked, 403/404/500 */
.authwrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box}
.authcard{width:100%;max-width:440px;background:var(--surface-raised);border:1px solid var(--border-strong);border-radius:var(--radius-2);padding:36px 32px;display:flex;flex-direction:column;gap:16px;box-sizing:border-box}
.authcard h1{margin:0;font-family:var(--font-display);font-weight:400;font-size:44px;line-height:1;letter-spacing:-0.02em;color:var(--text-strong)}
.authcard .note{margin:0}
.authcard .ds-btn{width:100%;margin-top:8px}
.authcard .back{font-size:var(--fs-ui);color:var(--text-muted)}

@media(max-width:700px){
  .ds-header .in{flex-wrap:wrap;gap:10px 20px;padding-top:12px;padding-bottom:12px}
  .ds-header .in>.ds-btn{margin-left:auto}
  .ds-nav{order:3;flex-basis:100%;flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px}
  .card,.rows li{grid-template-columns:1fr}
  .card-side{flex-direction:row;gap:12px}
  .editrow{grid-template-columns:1fr}
  .stat{padding-right:28px}.stat .n{font-size:44px}
  .tools .grow{display:none}
}
`;

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400;1,6..72,500&family=Geist:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">`;

interface Ctx {
  email: string | null;
  isAdmin: boolean;
}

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

// /connect and /self-host are reachable logged-out, so the nav has to work without an identity:
// show only the public links + a sign-in, and hide the account-scoped links until there's a session.
function nav(ctx: Ctx, active: string): string {
  const links: DsLink[] = ctx.email
    ? [
        { label: "achievements", href: "/dashboard" },
        { label: "not work", href: "/personal" },
        { label: "connect", href: "/connect" },
        { label: "self-host", href: "/self-host" },
        { label: "account", href: "/account" },
        ...(ctx.isAdmin ? [{ label: "admin", href: "/admin" }] : []),
      ]
    : [
        { label: "connect", href: "/connect" },
        { label: "self-host", href: "/self-host" },
      ];
  const cta = ctx.email
    ? `<a class="ds-btn sec sm" href="/auth/logout">sign out</a>`
    : `<a class="ds-btn sec sm" href="/dashboard">sign in</a>`;
  return dsHeader(links, active, cta);
}

function dsFooter(): string {
  return `<footer class="ds-foot"><div class="in">
    <span>brag·tracker</span>
    <nav><a href="/self-host">self-host</a><a href="/connect">connect</a></nav>
  </div></footer>`;
}

// Link previews (LinkedIn, Slack, X) + favicons. Crawlers need an absolute og:image URL; public/* is
// served by Workers static assets (wrangler.toml [assets]).
// ponytail: hardcoded hosted origin, so self-host previews show bragger.online's card; thread siteUrl in if that matters.
const OG_ORIGIN = "https://bragger.online";
const OG_DESC = "Claude Code logs what you ship as it happens, so review season starts with a record, not a blank page.";
const OG = `<meta name="description" content="${OG_DESC}"><meta property="og:type" content="website"><meta property="og:site_name" content="brag-tracker"><meta property="og:url" content="${OG_ORIGIN}/"><meta property="og:description" content="${OG_DESC}"><meta property="og:image" content="${OG_ORIGIN}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="627"><meta property="og:image:alt" content="brag-tracker: your wins, written down as they happen."><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png">`;

function page(title: string, inner: string, extraStyle = ""): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><meta property="og:title" content="${esc(title)}">${OG}${FONTS}<style>${STYLE}${extraStyle}</style></head><body>${inner}</body></html>`;
}

function card(a: Achievement, actions = false): string {
  const skills = a.skills.map((s) => `<span class="tag">${esc(s)}</span>`).join("");
  const links = a.links
    .map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label || l.url)}</a>`)
    .join(" · ");
  // Actions render only on the dashboard (actions=true), never on the read-only "not work" page.
  const actionRow = actions
    ? `<div class="cardactions">
        <button class="ds-btn sec sm" onclick="openEdit(${a.id})">edit</button>
        <button class="ds-btn danger sm" onclick="delCard(${a.id})">delete</button>
      </div>`
    : "";
  return `<article class="card" data-id="${a.id}" data-project="${esc(a.project)}">
    <div class="card-side"><span class="card-index">${String(a.id).padStart(2, "0")}</span><span>${esc(a.occurred_on)}</span></div>
    <div>
    <h2>${esc(a.title)} <span class="pill ${esc(a.status)}">${esc(a.status)}</span></h2>
    <div class="meta">${a.project ? esc(a.project) : "unassigned"}</div>
    <div class="field">${esc(a.summary)}</div>
    ${a.what_i_did ? `<div class="field"><b>what</b> ${esc(a.what_i_did)}</div>` : ""}
    ${a.impact ? `<div class="field"><b>impact</b> ${esc(a.impact)}</div>` : ""}
    ${a.complexity ? `<div class="field"><b>hard because</b> ${esc(a.complexity)}</div>` : ""}
    ${skills ? `<div class="field">${skills}</div>` : ""}
    ${links ? `<div class="field"><b>links</b> ${links}</div>` : ""}
    ${actionRow}
    </div>
  </article>`;
}

export function dashboardPage(items: Achievement[], ctx: Ctx): string {
  const projects = [...new Set(items.map((a) => a.project).filter(Boolean))];
  const count = (s: string) => items.filter((a) => a.status === s).length;
  const body =
    items.length === 0
      ? `<div class="empty">Nothing logged yet. Claude Code fills this in as you ship.</div>`
      : items.map((a) => card(a, true)).join("");

  return page(
    "brag-tracker",
    `${nav(ctx, "achievements")}
<main class="ds-wrap pg-app">
  <div class="ds-head">
    <span class="ds-kicker acc">// your record</span>
    <h1 class="ds-h2">Work, kept <em>as it happens.</em></h1>
    <p class="lead">A running record of the things you shipped, fixed, and figured out.</p>
  </div>

  <div class="stats">
    <div class="stat"><span class="n">${items.length}</span><span class="ds-kicker">all work</span></div>
    <div class="stat"><span class="n">${count("shipped")}</span><span class="ds-kicker">shipped</span></div>
    <div class="stat"><span class="n">${count("in-progress")}</span><span class="ds-kicker">in progress</span></div>
  </div>

  <div class="tools">
    <input id="q" placeholder="filter text…" aria-label="filter text" oninput="applyFilter()">
    <select id="proj" aria-label="project" onchange="applyFilter()">
      <option value="">all projects</option>
      ${projects.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("")}
    </select>
    <span class="grow"></span>
    <button class="ds-btn sec" onclick="doExport('resume')">résumé bullets</button>
    <button class="ds-btn sec" onclick="doExport('linkedin')">LinkedIn post</button>
  </div>
  <div class="count" id="count" style="margin-top:12px"></div>
  <div id="list">${body}</div>
</main>
${dsFooter()}

<dialog id="dlg">
  <h2 id="dlgTitle"></h2>
  <textarea id="dlgText" class="export" readonly></textarea>
  <div class="editactions" style="margin-top:14px">
    <button class="ds-btn" onclick="copyText()">copy</button>
    <button class="ds-btn sec" onclick="document.getElementById('dlg').close()">close</button>
    <span class="count" id="copied"></span>
  </div>
</dialog>

<dialog id="editDlg">
  <h2>Edit achievement</h2>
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
      <button class="ds-btn" type="submit">save</button>
      <button class="ds-btn sec" type="button" onclick="document.getElementById('editDlg').close()">cancel</button>
      <span class="count warn" id="editErr"></span>
    </div>
  </form>
</dialog>

<dialog id="confirmDlg">
  <h2 id="confirmTitle">// confirm</h2>
  <div class="note" id="confirmMsg"></div>
  <div class="dlgactions">
    <button class="ds-btn sec" id="confirmCancel">cancel</button>
    <button class="ds-btn" id="confirmOk">confirm</button>
  </div>
</dialog>

<dialog id="noticeDlg">
  <h2 id="noticeTitle">// notice</h2>
  <div class="note" id="noticeMsg"></div>
  <div class="dlgactions">
    <button class="ds-btn" id="noticeOk">ok</button>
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
    ok.className='ds-btn'+(opts.danger?' danger':'');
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
      ? `<div class="empty">Nothing here. Non-work entries (personal wins, journal notes) would land here, never on your résumé.</div>`
      : items.map(notWorkCard).join("");
  return page(
    "brag-tracker · not work",
    `${nav(ctx, "not work")}
<main class="ds-wrap pg-app">
  <div class="ds-head">
    <span class="ds-kicker acc">// set aside</span>
    <h1 class="ds-h2">Not work</h1>
    <p class="lead">brag-tracker is for work achievements. These were flagged as personal or diary entries, so they stay off your résumé and LinkedIn exports.</p>
  </div>
  <div id="list" style="margin-top:32px;border-top:1px solid var(--ink-1)">${body}</div>
</main>
${dsFooter()}`,
  );
}

// In-app connect guide: how to point any MCP agent at this server. mcpUrl is the live
// endpoint (from SITE_URL). Two paths: OAuth for GUI clients, static token for CLI/curl.
export function connectPage(mcpUrl: string, ctx: Ctx): string {
  const agents: [string, string][] = [
    ["Claude.ai (web/desktop)", "Settings → Connectors → Add custom connector → paste the URL above"],
    ["Claude Code (CLI)", `claude mcp add --transport http brag-tracker ${mcpUrl} --scope user`],
    ["ChatGPT", "Settings → Connectors (developer mode) → Add → paste the URL above"],
    ["Cursor", `~/.cursor/mcp.json → { "mcpServers": { "brag-tracker": { "url": "${mcpUrl}" } } }`],
    ["VS Code / Windsurf", "Add an MCP server of type HTTP with the URL above"],
  ];
  const rows = agents
    .map(([name, how]) => `<li><span class="name">${esc(name)}</span><span class="how">${esc(how)}</span></li>`)
    .join("");
  return page(
    "brag-tracker · connect",
    `${nav(ctx, "connect")}
<main>
<section class="ds-wrap pg">
  <span class="ds-kicker acc">// connect</span>
  <h1 class="pg-h1">Connect your <em>AI agent</em></h1>
  <p class="lead">Point any MCP-capable agent at brag-tracker. It logs your work automatically as you ship.</p>
  <div style="display:flex;flex-direction:column;gap:12px;margin-top:12px;border-top:1px solid var(--ink-1);padding-top:24px">
    <span class="ds-kicker">MCP server URL</span>
    <div style="display:flex;align-items:center;gap:24px;flex-wrap:wrap">
      <code id="mcpUrl" style="font-size:clamp(22px,3.4vw,40px);letter-spacing:-0.01em;color:var(--text-strong);word-break:break-all">${esc(mcpUrl)}</code>
      <button class="ds-btn lg" id="copyBtn" onclick="copyUrl()">copy URL</button>
    </div>
  </div>
</section>

<section class="ds-wrap pg-sec">
  <div class="ds-head" style="margin-bottom:36px">
    <div class="numrow"><span class="n-big">A</span><span class="ds-kicker">// Option A</span></div>
    <h2 class="ds-h2">OAuth <em style="color:var(--text-muted)">(recommended, any client)</em></h2>
    <p class="reading">Paste the URL into your client’s “add MCP server / connector” box. It sends you through Google sign-in and a one-tap approval, then stores the token itself. Nothing to copy.</p>
  </div>
  <ul class="rows">
    <li class="hd"><span>client</span><span>how to add</span></li>
    ${rows}
  </ul>
</section>

<section class="inv"><div class="ds-wrap">
  <div class="numrow"><span class="n-big">B</span><span class="ds-kicker">// Option B</span></div>
  <h2 class="ds-h2">API token <em>(CLI / curl / scripts)</em></h2>
  <p>${ctx.email ? `Grab your token from the <a href="/account">Account</a> page` : `<a href="/dashboard">Sign in</a>, then grab your token from the Account page`}, then pass it as the bearer:</p>
  <pre>claude mcp add --transport http brag-tracker ${esc(mcpUrl)} \\
  --scope user --header "Authorization: Bearer &lt;your API token&gt;"</pre>
</div></section>
</main>
${dsFooter()}
<script>
async function copyUrl(){
  var b=document.getElementById('copyBtn');
  try{await navigator.clipboard.writeText(document.getElementById('mcpUrl').textContent);b.textContent='copied';}catch(e){b.textContent='copy failed';}
  setTimeout(function(){b.textContent='copy URL';},1600);
}
</script>`,
  );
}

// Public installation guide. It lives in the hosted Worker so the source
// repository can remain private while the self-hosting path stays discoverable.
export function selfHostPage(ctx: Ctx): string {
  return page(
    "brag-tracker · self-host",
    `${nav(ctx, "self-host")}
<main>
<section class="ds-wrap pg">
  <span class="ds-kicker acc">// self-host</span>
  <h1 class="pg-h1">Keep the whole stack <em>on your machine.</em></h1>
  <p class="lead">Run Bragger with a local SQLite database and an offline-first MCP server. Your entries, credentials, and backups stay under your control.</p>
</section>

<section class="ds-wrap pg-sec">
  <ol class="steps">
    <li>
      <div class="l"><div class="numrow"><span class="n-big">01</span><span class="ds-kicker">// install</span></div>
        <h2>Start the published container</h2>
        <p>Docker is the quickest path. The image includes the local dashboard, SQLite storage, MCP endpoint, review queue, and theme switcher.</p></div>
      <div class="r"><pre class="code">docker pull ghcr.io/akhileshthykkat/bragger:latest
docker volume create bragger_data
docker run -d --name bragger --restart unless-stopped -p 127.0.0.1:8787:8787 -v bragger_data:/data ghcr.io/akhileshthykkat/bragger:latest</pre>
        <p>Keep the port bound to loopback unless you put the service behind an authenticated reverse proxy.</p></div>
    </li>
    <li>
      <div class="l"><div class="numrow"><span class="n-big">02</span><span class="ds-kicker">// first run</span></div>
        <h2>Create your local owner</h2>
        <p>Open the setup page once. The first owner receives the bearer token exactly once.</p></div>
      <div class="r"><pre class="code">open http://127.0.0.1:8787/setup
curl http://127.0.0.1:8787/health</pre>
        <p>The persistent database lives in the bragger_data Docker volume.</p></div>
    </li>
    <li>
      <div class="l"><div class="numrow"><span class="n-big">03</span><span class="ds-kicker">// connect</span></div>
        <h2>Point your agent at MCP</h2>
        <p>Use the token from setup to connect Claude Code, Cursor, VS Code, or another MCP client.</p></div>
      <div class="r"><pre class="code">claude mcp add --transport http bragger http://127.0.0.1:8787/mcp --scope user --header "Authorization: Bearer &lt;your token&gt;"</pre>
        <a href="/connect" style="width:fit-content">See client-specific connection examples →</a></div>
    </li>
    <li>
      <div class="l"><div class="numrow"><span class="n-big">04</span><span class="ds-kicker">// operate</span></div>
        <h2>Back up and upgrade safely</h2></div>
      <div class="r"><ul class="bul">
          <li><span>Keep the <code>bragger_data</code> volume in your normal backup system.</span></li>
          <li><span>Pin a version tag for repeatable upgrades instead of using <code>latest</code>.</span></li>
          <li><span>Run the service offline by default; outbound network access is not required.</span></li>
          <li><span>Export your data before upgrades and keep a tested restore path.</span></li>
        </ul>
        <p>For Cloudflare Worker + D1, use a separate Worker name, database, and site URL from the hosted deployment.</p></div>
    </li>
  </ol>
</section>

<section class="inv"><div class="ds-wrap">
  <span class="ds-kicker acc">// choose your deployment</span>
  <h2>Local Docker is the default.</h2>
  <p>Your self-hosted instance keeps the same MCP workflow while making storage and runtime ownership explicit.</p>
</div></section>
</main>
${dsFooter()}`,
  );
}

export function accountPage(ctx: Ctx, opts: { newToken?: string } = {}): string {
  return page(
    "brag-tracker · account",
    `${nav(ctx, "account")}
<main class="ds-wrap pg-app">
  <div class="ds-head" style="margin-bottom:40px">
    <span class="ds-kicker acc">// account</span>
    <h1 class="ds-h2">Account</h1>
  </div>
  <div class="kv">
    <span class="ds-kicker">Signed in as</span>
    <div class="tokenbox">${esc(ctx.email ?? "unknown")}</div>
  </div>
  <div class="kv">
    <h2>MCP API token</h2>
    <p class="reading">Point your Claude Code MCP client at <code>/mcp</code> with this token as the bearer. Rotating issues a new one and <span class="warn">immediately breaks the old</span>.</p>
    ${
      opts.newToken
        ? `<span class="ds-kicker ok">New token. Copy it now, it won't be shown again</span><div class="tokenbox fresh">${esc(opts.newToken)}</div>`
        : ""
    }
    <form method="POST" action="/account/rotate-token" onsubmit="return confirm('Rotate your API token? The current one stops working immediately.')">
      <button class="ds-btn sec" type="submit">rotate API token</button>
    </form>
  </div>
</main>
${dsFooter()}`,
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

  return page(
    "brag-tracker · admin",
    `${nav(ctx, "admin")}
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
    centredCard("// access removed", "Access removed", `The account for <b>${esc(email)}</b> has been blocked by the admin.`, `<a class="ds-btn sec" href="/auth/logout">sign out</a>`),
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

  return page(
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

<section class="inv"><div class="ds-wrap">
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

const GOOGLE_G = `<svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.9 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.6 6.1 29.6 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.6 6.1 29.6 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.3C29.2 34.9 26.7 36 24 36c-5.3 0-9.7-3.1-11.3-7.5l-6.5 5C9.6 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4 5.5l6.3 5.3C41.6 35.6 44 30.3 44 24c0-1.3-.1-2.3-.4-3.5z"/></svg>`;

// Shared centred card: brand, kicker, headline, note, then whatever action fits. One look for
// sign-in, signed-out, blocked and the error pages. Nav-free: these can hit anyone.
function centredCard(kicker: string, heading: string, note: string, action: string): string {
  return `<main class="authwrap"><div class="authcard">
    <a href="/" class="ds-brand" style="font-size:24px">brag·tracker</a>
    <span class="ds-kicker acc">${esc(kicker)}</span>
    <h1>${esc(heading)}</h1>
    <p class="note">${note}</p>
    ${action}
    <a class="back" href="/">back to home</a>
  </div></main>`;
}

function authCard(eyebrow: string, heading: string, note: string, cta: string): string {
  return centredCard(eyebrow, heading, esc(note), `<a class="ds-btn lg" href="/auth/google">${GOOGLE_G} ${esc(cta)}</a>`);
}

// A signed-in non-admin hit an admin-only page.
export function forbiddenPage(): string {
  return page("brag-tracker", centredCard("// 403", "Not allowed", "Admin only.", ""));
}

function noticePage(title: string, code: string, heading: string, note: string): string {
  return page(title, centredCard(`// ${code}`, heading, esc(note), ""));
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
