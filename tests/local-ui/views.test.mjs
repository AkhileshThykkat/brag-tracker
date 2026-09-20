import test from "node:test";
import assert from "node:assert/strict";
import { renderDashboard, renderLoginPage, renderSetupPage } from "../../src/local/views.ts";

const achievement = {
  id: 7,
  title: "<script>alert(1)</script>",
  summary: "Shipped a safer release path & kept the team moving.",
  what_i_did: "Built the deployment checks.",
  impact: "Fewer broken releases.",
  skills: ["TypeScript", "<unsafe-skill>"],
  complexity: "Several moving parts.",
  project: "Bragger & friends",
  links: [
    { label: "Safe link", url: "https://example.com/a?x=1&y=2" },
    { label: "Unsafe link", url: "javascript:alert(1)" },
  ],
  status: "shipped",
  occurred_on: "2026-09-20",
  created_at: "2026-09-20 10:00:00",
  kind: "work",
  sort_order: 1,
};

test("setup and login views expose accessible forms and the theme switcher", () => {
  const setup = renderSetupPage("Name <is> required");
  const login = renderLoginPage("Password & email did not match");

  assert.match(setup, /id="theme-control"/);
  assert.match(setup, /action="\/setup"/);
  assert.match(setup, /aria-describedby="help-password"/);
  assert.match(setup, /Name &lt;is&gt; required/);
  assert.match(login, /action="\/login"/);
  assert.match(login, /Password &amp; email did not match/);
});

test("dashboard escapes user content and omits unsafe link protocols", () => {
  const html = renderDashboard({
    achievements: [achievement],
    allAchievements: [achievement],
    filters: { query: "<find>" },
    projects: ["Bragger & friends"],
    skills: ["TypeScript", "<unsafe-skill>"],
    notice: "created",
  });

  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /Bragger &amp; friends/);
  assert.match(html, /href="https:\/\/example.com\/a\?x=1&amp;y=2"/);
  assert.doesNotMatch(html, /href="javascript:/i);
  assert.match(html, /id="theme-control"/);
  assert.match(html, /data-api="\/api\/achievements\/7"/);
  assert.match(html, /localStorage\.setItem\("bragger\.theme"/);
});

test("dashboard exposes the review queue and keeps exports behind approval", () => {
  const html = renderDashboard({
    achievements: [achievement],
    allAchievements: [achievement],
    filters: {},
    projects: [],
    skills: [],
  });

  assert.match(html, /id="review-queue-heading"/);
  assert.match(html, /data-review-queue/);
  assert.match(html, /fetch\("\/api\/review"/);
  assert.match(html, /\/api\/achievements\/" \+ encodeURIComponent\(button\.dataset\.reviewId\) \+ "\/review/);
  assert.match(html, /Approve as work/);
  assert.match(html, /Approve as personal/);
  assert.match(html, /Approve as diary/);
  assert.match(html, /classification_confidence/);
  assert.match(html, /classification_source/);
  assert.match(html, /classification_reason/);
  assert.match(html, /href="\/api\/export\?format=resume"/);
  assert.match(html, /href="\/api\/export\?format=linkedin"/);
  assert.match(html, /approved work entries only/);
});

test("dashboard exposes the browser local-first sync layer", () => {
  const html = renderDashboard({
    achievements: [achievement],
    allAchievements: [achievement],
    filters: {},
    projects: [],
    skills: [],
  });

  assert.match(html, /data-sync-status/);
  assert.match(html, /data-sync-label>Synced/);
  assert.match(html, /data-sync-detail/);
  assert.match(html, /data-sync-list/);
  assert.match(html, /data-draft-key="new-achievement"/);
  assert.match(html, /data-draft-key="achievement-7"/);
  assert.match(html, /indexedDB/);
  assert.match(html, /bragger-local-first/);
  assert.match(html, /client_mutation_id/);
  assert.match(html, /base_revision/);
  assert.match(html, /fetch\("\/api\/sync"/);
  assert.match(html, /credentials: "same-origin"/);
  assert.match(html, /addEventListener\("offline"/);
  assert.match(html, /addEventListener\("online"/);
  assert.match(html, /data-sync-retry/);
  assert.match(html, /data-sync-discard/);
  assert.match(html, /Pending changes/);
  assert.match(html, /Conflict needs review/);

  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]).find((value) => value.includes("indexedDB"));
  assert.ok(script, "the local-first browser script should be rendered");
  assert.doesNotThrow(() => new Function(script));
});
