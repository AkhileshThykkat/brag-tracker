import type { Achievement, AchievementStatus, LocalUser } from "./types.ts";

export interface DashboardFilters {
  query?: string;
  project?: string;
  skill?: string;
  status?: AchievementStatus;
}

export interface DashboardViewModel {
  achievements: Achievement[];
  allAchievements: Achievement[];
  filters: DashboardFilters;
  projects: string[];
  skills: string[];
  notice?: string;
  error?: string;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function safeHref(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed, "http://bragger.local");
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return trimmed;
  } catch {
    return null;
  }
}

function selected(value: string | undefined, expected: string): string {
  return value === expected ? " selected" : "";
}

function checked(value: boolean): string {
  return value ? " checked" : "";
}

function inputValue(value: unknown): string {
  return escapeHtml(value ?? "");
}

function noticeText(notice: string | undefined): string {
  const messages: Record<string, string> = {
    created: "Achievement saved.",
    updated: "Achievement updated.",
    deleted: "Achievement deleted.",
  };
  return notice && messages[notice] ? `<p class="notice" role="status">${messages[notice]}</p>` : "";
}

const THEME_BOOTSTRAP = `<script>
(function () {
  try {
    var saved = localStorage.getItem("bragger.theme");
    var theme = saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
    document.documentElement.dataset.theme = theme;
  } catch (_) {
    document.documentElement.dataset.theme = "system";
  }
}());
</script>`;

const UI_SCRIPT = `<script>
(function () {
  "use strict";
  var root = document.documentElement;
  var control = document.querySelector("[data-theme-control]");
  var DB_NAME = "bragger-local-first";
  var DB_VERSION = 1;
  var RETRY_LIMIT = 5;
  var RETRY_DELAYS = [1000, 3000, 10000, 30000, 60000];
  var dbPromise = null;
  var memoryOutbox = [];
  var clientIdPromise = null;
  var retryTimer = null;
  var syncUnavailable = false;
  var syncPanel = document.querySelector("[data-sync-status]");

  function setTheme(theme) {
    root.dataset.theme = theme;
    try { localStorage.setItem("bragger.theme", theme); } catch (_) {}
  }
  if (control) {
    control.value = root.dataset.theme || "system";
    control.addEventListener("change", function () { setTheme(control.value); });
  }

  function parseForm(form) {
    var data = new FormData(form);
    var value = function (name) { return String(data.get(name) || "").trim(); };
    var skills = value("skills").split(",").map(function (item) { return item.trim(); }).filter(Boolean);
    var links = value("links").split("\\n").map(function (line) {
      var parts = line.split("|");
      return { label: (parts.shift() || "Link").trim(), url: parts.join("|").trim() };
    }).filter(function (link) { return link.url; });
    var payload = {
      title: value("title"),
      summary: value("summary"),
      what_i_did: value("what_i_did"),
      impact: value("impact"),
      skills: skills,
      complexity: value("complexity"),
      project: value("project"),
      links: links,
      status: value("status") || "shipped",
      occurred_on: value("occurred_on")
    };
    if (!payload.occurred_on) delete payload.occurred_on;
    return payload;
  }

  function randomId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return "" + Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function openDatabase() {
    if (dbPromise) return dbPromise;
    if (!window.indexedDB) return Promise.reject(new Error("IndexedDB is unavailable in this browser."));
    dbPromise = new Promise(function (resolve, reject) {
      var request;
      try { request = window.indexedDB.open(DB_NAME, DB_VERSION); } catch (error) { reject(error); return; }
      request.onupgradeneeded = function () {
        var database = request.result;
        if (!database.objectStoreNames.contains("meta")) database.createObjectStore("meta", { keyPath: "key" });
        if (!database.objectStoreNames.contains("drafts")) database.createObjectStore("drafts", { keyPath: "key" });
        if (!database.objectStoreNames.contains("outbox")) database.createObjectStore("outbox", { keyPath: "id" });
      };
      request.onsuccess = function () {
        var database = request.result;
        database.onversionchange = function () { database.close(); };
        resolve(database);
      };
      request.onerror = function () { reject(request.error || new Error("IndexedDB could not be opened.")); };
    }).catch(function (error) {
      dbPromise = null;
      throw error;
    });
    return dbPromise;
  }

  function idbRequest(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error("Browser storage failed.")); };
    });
  }

  async function idbGet(storeName, key) {
    var database = await openDatabase();
    var transaction = database.transaction(storeName, "readonly");
    return idbRequest(transaction.objectStore(storeName).get(key));
  }

  async function idbGetAll(storeName) {
    var database = await openDatabase();
    var transaction = database.transaction(storeName, "readonly");
    return idbRequest(transaction.objectStore(storeName).getAll());
  }

  async function idbPut(storeName, value) {
    var database = await openDatabase();
    var transaction = database.transaction(storeName, "readwrite");
    return idbRequest(transaction.objectStore(storeName).put(value));
  }

  async function idbDelete(storeName, key) {
    var database = await openDatabase();
    var transaction = database.transaction(storeName, "readwrite");
    return idbRequest(transaction.objectStore(storeName).delete(key));
  }

  async function getClientId() {
    if (clientIdPromise) return clientIdPromise;
    clientIdPromise = (async function () {
      try {
        var saved = localStorage.getItem("bragger.client-id");
        if (saved) return saved;
      } catch (_) {}
      try {
        var stored = await idbGet("meta", "client-id");
        if (stored && stored.value) return stored.value;
      } catch (_) {}
      var created = "client-" + randomId();
      try { localStorage.setItem("bragger.client-id", created); } catch (_) {}
      try { await idbPut("meta", { key: "client-id", value: created }); } catch (_) {}
      return created;
    }());
    return clientIdPromise;
  }

  async function getCursor() {
    try {
      var stored = await idbGet("meta", "sync-cursor");
      return stored && Number.isSafeInteger(stored.value) ? stored.value : 0;
    } catch (_) {
      markStorageUnavailable();
      return 0;
    }
  }

  async function setCursor(value) {
    if (!Number.isSafeInteger(value) || value < 0) return;
    try { await idbPut("meta", { key: "sync-cursor", value: value }); } catch (_) { markStorageUnavailable(); }
  }

  function draftValue(form) {
    var draft = {};
    form.querySelectorAll("[name]").forEach(function (field) {
      if (field.type === "password" || field.name === "") return;
      draft[field.name] = field.value;
    });
    return draft;
  }

  async function saveDraft(form) {
    if (!form.dataset.draftKey) return;
    try {
      var draft = draftValue(form);
      var hasContent = Object.keys(draft).some(function (key) { return draft[key] && key !== "occurred_on"; });
      if (hasContent) await idbPut("drafts", { key: form.dataset.draftKey, updatedAt: new Date().toISOString(), values: draft });
      else await idbDelete("drafts", form.dataset.draftKey);
    } catch (_) {
      markStorageUnavailable();
    }
  }

  async function restoreDraft(form) {
    if (!form.dataset.draftKey) return;
    try {
      var stored = await idbGet("drafts", form.dataset.draftKey);
      if (!stored || !stored.values) return;
      Object.keys(stored.values).forEach(function (name) {
        var field = form.elements.namedItem(name);
        if (!field || (form.dataset.draftMode !== "new" && field.value)) return;
        field.value = stored.values[name];
      });
      var status = form.querySelector("[data-form-status]");
      if (status) status.textContent = "Draft restored from this browser.";
    } catch (_) {
      markStorageUnavailable();
    }
  }

  async function clearDraft(form) {
    if (!form.dataset.draftKey) return;
    try { await idbDelete("drafts", form.dataset.draftKey); } catch (_) { markStorageUnavailable(); }
  }

  function mutationFromForm(form, method, payload) {
    var path = form.dataset.api || form.action || "/api/achievements";
    var idMatch = path.match(/\\/api\\/achievements\\/(\\d+)/);
    var entityId = idMatch ? idMatch[1] : "local-" + randomId();
    var operation = method === "DELETE" ? "delete" : method === "PATCH" ? "update" : "create";
    var mutationId = randomId();
    return {
      id: mutationId,
      mutationId: mutationId,
      client_mutation_id: mutationId,
      clientId: null,
      entity: "achievement",
      operation: operation,
      entityId: entityId,
      baseVersion: form.dataset.baseRevision ? Number(form.dataset.baseRevision) : null,
      base_revision: form.dataset.baseRevision ? Number(form.dataset.baseRevision) : null,
      payload: operation === "delete" ? null : payload,
      createdAt: new Date().toISOString(),
      attempts: 0,
      nextAttemptAt: 0,
      state: "pending",
      endpoint: path,
      method: method,
      lastError: ""
    };
  }

  async function listOutbox() {
    var stored = [];
    try { stored = await idbGetAll("outbox"); } catch (_) { markStorageUnavailable(); }
    var all = stored.concat(memoryOutbox);
    var unique = {};
    all.forEach(function (entry) { unique[entry.id] = entry; });
    return Object.keys(unique).map(function (key) { return unique[key]; }).sort(function (a, b) { return a.createdAt.localeCompare(b.createdAt); });
  }

  async function putOutbox(entry) {
    try { await idbPut("outbox", entry); } catch (_) { memoryOutbox = memoryOutbox.filter(function (item) { return item.id !== entry.id; }).concat(entry); markStorageUnavailable(); }
  }

  async function removeOutbox(id) {
    memoryOutbox = memoryOutbox.filter(function (entry) { return entry.id !== id; });
    try { await idbDelete("outbox", id); } catch (_) { markStorageUnavailable(); }
  }

  function markStorageUnavailable() {
    if (!syncPanel) return;
    syncPanel.dataset.storage = "unavailable";
  }

  function syncEntryLabel(entry) {
    var operation = entry.operation === "create" ? "New achievement" : entry.operation === "update" ? "Edited achievement" : "Deleted achievement";
    var title = entry.payload && entry.payload.title ? String(entry.payload.title) : "";
    return title ? operation + ": " + title : operation;
  }

  function renderSyncStatus(entries) {
    if (!syncPanel) return;
    var label = syncPanel.querySelector("[data-sync-label]");
    var detail = syncPanel.querySelector("[data-sync-detail]");
    var list = syncPanel.querySelector("[data-sync-list]");
    var pending = entries.filter(function (entry) { return entry.state === "pending"; });
    var conflicts = entries.filter(function (entry) { return entry.state === "conflict"; });
    var offline = navigator.onLine === false;
    var storageUnavailable = syncPanel.dataset.storage === "unavailable";
    var state = conflicts.length ? "conflict" : offline ? "offline" : pending.length ? "pending" : storageUnavailable ? "storage-unavailable" : syncUnavailable ? "local-only" : "synced";
    syncPanel.dataset.syncState = state;
    if (label) label.textContent = state === "conflict" ? "Conflict needs review" : state === "offline" ? "Offline" : state === "pending" ? "Pending changes" : state === "storage-unavailable" ? "Browser storage unavailable" : state === "local-only" ? "Local only" : "Synced";
    if (detail) {
      if (conflicts.length) detail.textContent = conflicts.length + " change" + (conflicts.length === 1 ? "" : "s") + " needs your decision.";
      else if (offline) detail.textContent = pending.length + " queued change" + (pending.length === 1 ? "" : "s") + ". They stay in this browser until you reconnect.";
      else if (pending.length) detail.textContent = pending.length + " change" + (pending.length === 1 ? "" : "s") + " waiting for sync.";
      else if (storageUnavailable) detail.textContent = "IndexedDB is unavailable. The local server remains usable, but browser drafts and queued changes last only in this tab.";
      else if (syncUnavailable) detail.textContent = "The optional /api/sync endpoint is unavailable. Your local server remains usable.";
      else detail.textContent = "No browser changes are waiting to be sent.";
    }
    if (!list) return;
    list.replaceChildren();
    entries.forEach(function (entry) {
      var item = document.createElement("li");
      item.className = "sync-item";
      var copy = document.createElement("div");
      var title = document.createElement("strong");
      title.textContent = syncEntryLabel(entry);
      copy.appendChild(title);
      var meta = document.createElement("span");
      meta.className = "help";
      meta.textContent = entry.state === "conflict" ? "Conflict: " + (entry.lastError || "server version changed") : "Pending · attempt " + Math.min(entry.attempts || 0, RETRY_LIMIT) + "/" + RETRY_LIMIT;
      copy.appendChild(meta);
      item.appendChild(copy);
      var actions = document.createElement("div");
      actions.className = "sync-item-actions";
      var retry = document.createElement("button");
      retry.type = "button";
      retry.className = "button";
      retry.dataset.syncRetry = entry.id;
      retry.textContent = entry.state === "conflict" ? "Retry sync" : "Retry";
      retry.setAttribute("aria-label", "Retry " + syncEntryLabel(entry));
      actions.appendChild(retry);
      var discard = document.createElement("button");
      discard.type = "button";
      discard.className = "button danger";
      discard.dataset.syncDiscard = entry.id;
      discard.textContent = "Discard";
      discard.setAttribute("aria-label", "Discard " + syncEntryLabel(entry));
      actions.appendChild(discard);
      item.appendChild(actions);
      list.appendChild(item);
    });
    syncPanel.hidden = false;
  }

  async function refreshSyncStatus() { renderSyncStatus(await listOutbox()); }

  async function enqueueMutation(form, method, payload, errorMessage) {
    var entry = mutationFromForm(form, method, payload);
    entry.clientId = await getClientId();
    entry.lastError = errorMessage || "Waiting for a connection.";
    await putOutbox(entry);
    await refreshSyncStatus();
    return entry;
  }

  async function syncPayload(entries, clientId) {
    var payload = {
      cursor: await getCursor(),
      limit: 100,
      dry_run: false,
      mutations: entries.map(function (entry) {
        var mutation = {
          client_mutation_id: entry.client_mutation_id,
          operation: entry.operation,
          data: entry.payload
        };
        if (entry.operation !== "create") mutation.achievement_id = Number(entry.entityId);
        if (entry.base_revision !== null && entry.base_revision !== undefined) mutation.base_revision = entry.base_revision;
        if (entry.operation === "delete") delete mutation.data;
        return mutation;
      })
    };
    // Keep the client identity available to compatible sync adapters without
    // making it an authority field for the local server.
    payload.client_id = clientId;
    return payload;
  }

  function responseResults(body) {
    var results = [];
    if (Array.isArray(body.results)) results = results.concat(body.results);
    if (Array.isArray(body.applied)) results = results.concat(body.applied.map(function (item) { return { mutationId: item.mutationId || item.mutation_id || item.client_mutation_id || item, status: "applied" }; }));
    if (Array.isArray(body.duplicates)) results = results.concat(body.duplicates.map(function (item) { return { mutationId: item.mutationId || item.mutation_id || item.client_mutation_id || item, status: "duplicate" }; }));
    if (Array.isArray(body.conflicts)) results = results.concat(body.conflicts.map(function (item) { return { mutationId: item.mutationId || item.mutation_id || item.client_mutation_id, status: "conflict", conflict: item, error: item.reason }; }));
    return results;
  }

  async function flushOutbox(force) {
    if (navigator.onLine === false && !force) { await refreshSyncStatus(); return; }
    var entries = await listOutbox();
    var ready = entries.filter(function (entry) { return entry.state === "pending" && (force || !entry.nextAttemptAt || entry.nextAttemptAt <= Date.now()) && (force || (entry.attempts || 0) < RETRY_LIMIT); });
    if (!ready.length) { renderSyncStatus(entries); return; }
    var clientId = await getClientId();
    try {
      var response = await fetch("/api/sync", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(await syncPayload(ready, clientId))
      });
      var body = await response.json().catch(function () { return {}; });
      if (response.status === 404 || response.status === 405) {
        syncUnavailable = true;
        renderSyncStatus(entries);
        return;
      }
      if (!response.ok) throw new Error(body.error || "Sync could not be completed.");
      syncUnavailable = false;
      if (Number.isSafeInteger(body.cursor)) await setCursor(body.cursor);
      var results = responseResults(body);
      for (var i = 0; i < ready.length; i += 1) {
        var entry = ready[i];
        var result = results.find(function (candidate) { return candidate.mutationId === entry.mutationId || candidate.mutation_id === entry.mutationId || candidate.client_mutation_id === entry.mutationId; });
        var status = result && String(result.status || "").toLowerCase();
        if (status === "conflict" || status === "rejected") {
          entry.state = "conflict";
          entry.lastError = result.error || (result.conflict && (result.conflict.reason || result.conflict.message)) || "The server needs a decision.";
          await putOutbox(entry);
        } else if (status === "applied" || status === "duplicate" || (!result && body.accepted === true)) {
          await removeOutbox(entry.id);
        } else {
          entry.attempts = (entry.attempts || 0) + 1;
          entry.nextAttemptAt = Date.now() + RETRY_DELAYS[Math.min(entry.attempts - 1, RETRY_DELAYS.length - 1)];
          entry.lastError = "The sync response did not acknowledge this change.";
          await putOutbox(entry);
        }
      }
    } catch (error) {
      syncUnavailable = error && error.name === "TypeError" ? false : syncUnavailable;
      for (var j = 0; j < ready.length; j += 1) {
        var failed = ready[j];
        failed.attempts = (failed.attempts || 0) + 1;
        failed.nextAttemptAt = Date.now() + RETRY_DELAYS[Math.min(failed.attempts - 1, RETRY_DELAYS.length - 1)];
        failed.lastError = error instanceof Error ? error.message : "Sync failed.";
        await putOutbox(failed);
      }
    }
    var remaining = await listOutbox();
    renderSyncStatus(remaining);
    var hasRetryable = remaining.some(function (entry) { return entry.state === "pending" && (entry.attempts || 0) < RETRY_LIMIT; });
    if (hasRetryable && navigator.onLine !== false) {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(function () { flushOutbox(false); }, RETRY_DELAYS[0]);
    }
  }

  async function retryEntry(id) {
    var entries = await listOutbox();
    var entry = entries.find(function (item) { return item.id === id; });
    if (!entry) return;
    entry.state = "pending";
    entry.attempts = 0;
    entry.nextAttemptAt = 0;
    entry.lastError = "Retry requested.";
    await putOutbox(entry);
    syncUnavailable = false;
    await flushOutbox(true);
  }

  async function discardEntry(id) {
    if (!window.confirm("Discard this browser change? It will not be sent to the local server.")) return;
    await removeOutbox(id);
    await refreshSyncStatus();
  }

  function isQueueableFailure(response, error) {
    if (navigator.onLine === false) return true;
    if (error && error.name === "TypeError") return true;
    return response && [408, 425, 429, 500, 502, 503, 504].indexOf(response.status) >= 0;
  }

  document.querySelectorAll("form[data-async]").forEach(function (form) {
    var draftTimer;
    form.querySelectorAll("[name]").forEach(function (field) {
      field.addEventListener("input", function () {
        clearTimeout(draftTimer);
        draftTimer = setTimeout(function () { saveDraft(form); }, 400);
      });
    });
    restoreDraft(form);
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var status = form.querySelector("[data-form-status]");
      var method = form.dataset.method || "POST";
      var payload = method === "DELETE" ? null : parseForm(form);
      if (status) status.textContent = "Saving…";
      try {
        var options = { method: method, credentials: "same-origin", headers: { "content-type": "application/json", "x-client-mutation-id": randomId() } };
        if (method !== "DELETE") options.body = JSON.stringify(payload);
        var response = await fetch(form.dataset.api || form.action, options);
        var body = await response.json().catch(function () { return {}; });
        if (!response.ok) {
          if (isQueueableFailure(response)) {
            var queuedResponse = await enqueueMutation(form, method, payload, body.error || "The server is temporarily unavailable.");
            if (status) status.textContent = "Saved in this browser. Pending sync: " + queuedResponse.mutationId.slice(0, 8) + "…";
            return;
          }
          throw new Error(body.error || "The change could not be saved.");
        }
        await clearDraft(form);
        window.location.reload();
      } catch (error) {
        if (isQueueableFailure(null, error)) {
          try {
            var queued = await enqueueMutation(form, method, payload, "Waiting for a connection.");
            if (status) status.textContent = "Saved in this browser. Pending sync: " + queued.mutationId.slice(0, 8) + "…";
          } catch (_) {
            if (status) status.textContent = "Offline storage is unavailable. Keep this tab open and retry when connected.";
          }
        } else if (status) status.textContent = error instanceof Error ? error.message : "The change could not be saved.";
      }
    });
  });

  if (syncPanel) {
    syncPanel.addEventListener("click", function (event) {
      var retry = event.target.closest("button[data-sync-retry]");
      var discard = event.target.closest("button[data-sync-discard]");
      if (retry) retryEntry(retry.dataset.syncRetry);
      if (discard) discardEntry(discard.dataset.syncDiscard);
    });
  }
  window.addEventListener("offline", function () { refreshSyncStatus(); });
  window.addEventListener("online", function () { syncUnavailable = false; flushOutbox(true); });
  refreshSyncStatus().then(function () { flushOutbox(false); });

  var reviewQueue = document.querySelector("[data-review-queue]");
  if (reviewQueue) {
    var reviewList = reviewQueue.querySelector("[data-review-list]");
    var reviewStatus = reviewQueue.querySelector("[data-review-status]");
    var reviewEmpty = reviewQueue.querySelector("[data-review-empty]");
    var reviewError = reviewQueue.querySelector("[data-review-error]");

    function reviewText(value, fallback) {
      return value === null || value === undefined || value === "" ? fallback : String(value);
    }

    function metadata(label, value) {
      var item = document.createElement("span");
      item.textContent = label + ": " + value;
      return item;
    }

    function renderReviewItem(achievement) {
      var article = document.createElement("article");
      article.className = "review-item";

      var heading = document.createElement("div");
      heading.className = "review-item-heading";
      var title = document.createElement("h3");
      title.textContent = reviewText(achievement.title, "Untitled achievement");
      heading.appendChild(title);
      var date = document.createElement("span");
      date.className = "help";
      date.textContent = reviewText(achievement.occurred_on, "Undated");
      heading.appendChild(date);
      article.appendChild(heading);

      var summary = document.createElement("p");
      summary.className = "achievement-summary";
      summary.textContent = reviewText(achievement.summary, "No summary provided.");
      article.appendChild(summary);

      var details = document.createElement("div");
      details.className = "review-meta";
      details.appendChild(metadata("Suggested kind", reviewText(achievement.kind, "work")));
      var confidence = typeof achievement.classification_confidence === "number"
        ? Math.round(achievement.classification_confidence * 100) + "%"
        : "unknown";
      details.appendChild(metadata("Confidence", confidence));
      details.appendChild(metadata("Source", reviewText(achievement.classification_source, "unknown")));
      details.appendChild(metadata("Version", reviewText(achievement.classification_version, "unknown")));
      article.appendChild(details);

      var reason = document.createElement("p");
      reason.className = "review-reason";
      reason.textContent = "Why it needs review: " + reviewText(achievement.classification_reason, "The classifier could not make a confident decision.");
      article.appendChild(reason);

      var actions = document.createElement("div");
      actions.className = "review-actions";
      actions.setAttribute("aria-label", "Approve this achievement");
      [
        ["work", "Approve as work", "primary"],
        ["personal", "Approve as personal", ""],
        ["diary", "Approve as diary", ""],
      ].forEach(function (option) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = option[2] ? "button " + option[2] : "button";
        button.dataset.reviewKind = option[0];
        button.dataset.reviewId = String(achievement.id);
        button.textContent = option[1];
        actions.appendChild(button);
      });
      article.appendChild(actions);
      return article;
    }

    function showReviewError(message) {
      if (reviewStatus) reviewStatus.hidden = true;
      if (reviewError) {
        reviewError.hidden = false;
        reviewError.textContent = message;
      }
    }

    async function loadReviewQueue() {
      try {
        var response = await fetch("/api/review", { credentials: "same-origin", headers: { accept: "application/json" } });
        var body = await response.json().catch(function () { return {}; });
        if (!response.ok) throw new Error(body.error || "The review queue could not be loaded.");
        var achievements = Array.isArray(body.achievements) ? body.achievements : [];
        if (reviewStatus) reviewStatus.hidden = true;
        if (!reviewList || !reviewEmpty) return;
        reviewList.replaceChildren();
        reviewEmpty.hidden = achievements.length !== 0;
        achievements.forEach(function (achievement) { reviewList.appendChild(renderReviewItem(achievement)); });
      } catch (error) {
        showReviewError(error instanceof Error ? error.message : "The review queue could not be loaded.");
      }
    }

    reviewQueue.addEventListener("click", async function (event) {
      var button = event.target.closest("button[data-review-kind]");
      if (!button) return;
      button.disabled = true;
      var itemStatus = document.createElement("span");
      itemStatus.className = "help";
      itemStatus.setAttribute("role", "status");
      itemStatus.textContent = "Saving…";
      button.parentElement.appendChild(itemStatus);
      try {
        var response = await fetch("/api/achievements/" + encodeURIComponent(button.dataset.reviewId) + "/review", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ review_state: "approved", kind: button.dataset.reviewKind }),
        });
        var body = await response.json().catch(function () { return {}; });
        if (!response.ok) throw new Error(body.error || "The review could not be saved.");
        window.location.reload();
      } catch (error) {
        button.disabled = false;
        itemStatus.textContent = error instanceof Error ? error.message : "The review could not be saved.";
      }
    });

    loadReviewQueue();
  }
}());
</script>`;

const STYLES = `<style>
:root {
  color-scheme: light;
  --paper: #f5f0e7;
  --paper-deep: #e9e0d2;
  --ink: #25221e;
  --muted: #756d63;
  --rule: #d8ccbc;
  --accent: #b44b2d;
  --accent-deep: #87351f;
  --accent-wash: #f1d6c8;
  --panel: rgba(255, 252, 246, .76);
  --danger: #9a2f2f;
  --focus: #1d6f71;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, sans-serif;
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --paper: #201d1a;
  --paper-deep: #2b2621;
  --ink: #f4eee4;
  --muted: #b8aa9b;
  --rule: #51463d;
  --accent: #e07853;
  --accent-deep: #ffb196;
  --accent-wash: #4a2e25;
  --panel: rgba(43, 38, 33, .86);
  --danger: #ff8b80;
  --focus: #72d7d4;
}
@media (prefers-color-scheme: dark) {
  :root[data-theme="system"] {
    color-scheme: dark;
    --paper: #201d1a;
    --paper-deep: #2b2621;
    --ink: #f4eee4;
    --muted: #b8aa9b;
    --rule: #51463d;
    --accent: #e07853;
    --accent-deep: #ffb196;
    --accent-wash: #4a2e25;
    --panel: rgba(43, 38, 33, .86);
    --danger: #ff8b80;
    --focus: #72d7d4;
  }
}
* { box-sizing: border-box; }
html { background: var(--paper); }
body { margin: 0; min-width: 320px; background: var(--paper); color: var(--ink); line-height: 1.55; }
body::before { content: ""; display: block; height: 7px; background: var(--accent); }
a { color: var(--accent-deep); }
a:hover { color: var(--accent); }
button, input, textarea, select { font: inherit; }
button, .button { cursor: pointer; }
button:focus-visible, a:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible, summary:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
.shell { width: min(1120px, calc(100% - 40px)); margin: 0 auto; }
.site-header { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 27px 0 25px; border-bottom: 1px solid var(--rule); }
.wordmark { color: var(--ink); text-decoration: none; font: 700 .82rem/1 ui-monospace, SFMono-Regular, monospace; letter-spacing: .12em; }
.wordmark span { color: var(--accent); }
.header-actions { display: flex; align-items: center; gap: 14px; }
.theme-control { display: flex; align-items: center; gap: 8px; color: var(--muted); font: .72rem/1 ui-monospace, SFMono-Regular, monospace; }
.theme-control select { border: 1px solid var(--rule); border-radius: 3px; padding: 7px 26px 7px 9px; background: var(--panel); color: var(--ink); }
.quiet-button, .button { border: 1px solid var(--rule); border-radius: 3px; padding: 10px 14px; background: var(--panel); color: var(--ink); text-decoration: none; }
.quiet-button:hover, .button:hover { border-color: var(--accent); color: var(--accent-deep); }
.button.primary { border-color: var(--accent); background: var(--accent); color: #fffaf3; }
.button.primary:hover { background: var(--accent-deep); border-color: var(--accent-deep); color: #fffaf3; }
.button.danger { color: var(--danger); }
.main { padding: 58px 0 90px; }
.eyebrow { margin: 0 0 12px; color: var(--accent); font: 700 .74rem/1.2 ui-monospace, SFMono-Regular, monospace; letter-spacing: .1em; }
h1, h2, h3, p { margin-top: 0; }
h1 { max-width: 780px; margin-bottom: 22px; font: 500 clamp(2.6rem, 7vw, 5.8rem)/.96 Georgia, "Times New Roman", serif; letter-spacing: -.055em; }
h2 { margin-bottom: 10px; font: 600 clamp(1.4rem, 3vw, 2rem)/1.1 Georgia, "Times New Roman", serif; }
h3 { margin-bottom: 8px; font-size: 1.05rem; }
.lede { max-width: 610px; color: var(--muted); font-size: 1.12rem; }
.panel { border: 1px solid var(--rule); background: var(--panel); }
.narrow { width: min(580px, 100%); }
.form-panel { padding: clamp(24px, 5vw, 48px); }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px 20px; }
.field { display: grid; gap: 7px; }
.field.full { grid-column: 1 / -1; }
.field label { color: var(--muted); font: 700 .73rem/1.2 ui-monospace, SFMono-Regular, monospace; }
.field input, .field textarea, .field select, .filter input, .filter select { width: 100%; border: 1px solid var(--rule); border-radius: 2px; padding: 11px 12px; background: var(--paper); color: var(--ink); }
.field textarea { min-height: 100px; resize: vertical; }
.help { color: var(--muted); font-size: .86rem; }
.form-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-top: 24px; }
.error { margin: 0 0 20px; border-left: 4px solid var(--danger); padding: 12px 14px; background: var(--accent-wash); color: var(--danger); }
.notice { border-left: 4px solid var(--accent); padding: 12px 14px; background: var(--accent-wash); }
.dashboard-intro { display: flex; justify-content: space-between; align-items: end; gap: 28px; margin-bottom: 42px; }
.dashboard-intro h1 { margin-bottom: 12px; }
.dashboard-intro .lede { margin-bottom: 0; }
.stats { display: flex; align-items: baseline; gap: 10px; white-space: nowrap; }
.stat-number { font: 500 3rem/.9 Georgia, serif; color: var(--accent); }
.stat-label { color: var(--muted); font: .7rem ui-monospace, SFMono-Regular, monospace; }
.filters { display: grid; grid-template-columns: minmax(180px, 1.5fr) repeat(3, minmax(130px, 1fr)) auto; gap: 10px; align-items: end; margin-bottom: 26px; padding-bottom: 24px; border-bottom: 1px solid var(--rule); }
.filter { display: grid; gap: 6px; }
.filter label { color: var(--muted); font: .68rem ui-monospace, SFMono-Regular, monospace; }
.filter-actions { display: flex; gap: 8px; }
.section-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 20px; margin: 30px 0 10px; }
.section-heading h2 { margin: 0; }
.section-heading p { color: var(--muted); font-size: .88rem; }
.achievement-list { border-top: 1px solid var(--rule); }
.achievement { display: grid; grid-template-columns: 58px minmax(0, 1fr); gap: 18px; padding: 25px 0 27px; border-bottom: 1px solid var(--rule); }
.achievement-index { color: var(--accent); font: .76rem ui-monospace, SFMono-Regular, monospace; padding-top: 5px; }
.achievement-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 15px; margin-bottom: 9px; color: var(--muted); font: .72rem ui-monospace, SFMono-Regular, monospace; }
.status { color: var(--accent-deep); }
.achievement h3 { font: 600 clamp(1.2rem, 2.5vw, 1.65rem)/1.15 Georgia, serif; }
.achievement-summary { max-width: 720px; margin-bottom: 13px; font-size: 1.02rem; }
.achievement-detail { color: var(--muted); max-width: 720px; }
.tag-list { display: flex; flex-wrap: wrap; gap: 6px; margin: 15px 0 0; padding: 0; list-style: none; }
.tag { border: 1px solid var(--rule); border-radius: 999px; padding: 3px 9px; color: var(--muted); font-size: .76rem; }
.achievement-links { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 14px; font-size: .88rem; }
.edit-details { margin-top: 20px; border-top: 1px solid var(--rule); padding-top: 15px; }
.edit-details summary { color: var(--accent-deep); cursor: pointer; font: .74rem ui-monospace, SFMono-Regular, monospace; }
.edit-details form { margin-top: 18px; }
.review-section { margin: 42px 0 48px; border: 1px solid var(--rule); background: var(--panel); }
.review-section-header { padding: 24px 25px 20px; border-bottom: 1px solid var(--rule); }
.review-section-header h2 { margin-bottom: 8px; }
.review-section-header p { max-width: 720px; margin-bottom: 0; color: var(--muted); }
.review-list { padding: 0 25px; }
.review-item { padding: 24px 0; border-bottom: 1px solid var(--rule); }
.review-item:last-child { border-bottom: 0; }
.review-item-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 20px; }
.review-item h3 { margin-bottom: 8px; font: 600 clamp(1.2rem, 2.5vw, 1.65rem)/1.15 Georgia, serif; }
.review-item .achievement-summary { margin-bottom: 15px; }
.review-meta { display: flex; flex-wrap: wrap; gap: 7px 16px; color: var(--muted); font: .72rem ui-monospace, SFMono-Regular, monospace; }
.review-reason { margin: 14px 0 0; color: var(--muted); font-size: .9rem; }
.review-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 9px; margin-top: 20px; }
.review-empty, .review-error, .review-loading { margin: 0; padding: 22px 25px; color: var(--muted); }
.review-error { border-left: 4px solid var(--danger); color: var(--danger); background: var(--accent-wash); }
.sync-panel { margin: 0 0 30px; border: 1px solid var(--rule); background: var(--panel); }
.sync-panel[hidden] { display: none; }
.sync-panel[data-sync-state="offline"], .sync-panel[data-sync-state="conflict"] { border-color: var(--accent); }
.sync-panel[data-sync-state="storage-unavailable"] { border-color: var(--danger); }
.sync-panel[data-storage="unavailable"] { border-color: var(--danger); }
.sync-header { display: flex; align-items: baseline; justify-content: space-between; gap: 20px; padding: 17px 20px 13px; }
.sync-heading { display: flex; align-items: center; gap: 10px; margin: 0; font: 600 1.1rem Georgia, serif; }
.sync-badge { display: inline-flex; align-items: center; border: 1px solid var(--rule); border-radius: 999px; padding: 3px 8px; color: var(--muted); font: .68rem ui-monospace, SFMono-Regular, monospace; }
.sync-panel[data-sync-state="conflict"] .sync-badge { border-color: var(--danger); color: var(--danger); }
.sync-panel[data-sync-state="offline"] .sync-badge, .sync-panel[data-sync-state="pending"] .sync-badge { border-color: var(--accent); color: var(--accent-deep); }
.sync-detail { margin: 0; padding: 0 20px 15px; color: var(--muted); font-size: .88rem; }
.sync-list { margin: 0; padding: 0 20px; list-style: none; border-top: 1px solid var(--rule); }
.sync-item { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 13px 0; border-bottom: 1px solid var(--rule); }
.sync-item:last-child { border-bottom: 0; }
.sync-item strong { display: block; margin-bottom: 3px; font-size: .9rem; }
.sync-item-actions { display: flex; flex-wrap: wrap; gap: 7px; }
.sync-item-actions .button { padding: 7px 10px; font-size: .78rem; }
.export-boundary { display: flex; align-items: center; justify-content: space-between; gap: 24px; margin: 32px 0 42px; padding: 20px 0; border-top: 1px solid var(--rule); border-bottom: 1px solid var(--rule); }
.export-boundary h2 { margin-bottom: 6px; font-size: 1.35rem; }
.export-boundary p { max-width: 660px; margin-bottom: 0; color: var(--muted); font-size: .9rem; }
.export-actions { display: flex; flex-wrap: wrap; gap: 8px; white-space: nowrap; }
.empty { border: 1px dashed var(--rule); padding: 38px 25px; color: var(--muted); }
.empty strong { display: block; margin-bottom: 6px; color: var(--ink); font: 600 1.25rem Georgia, serif; }
.token-box { overflow-wrap: anywhere; margin: 20px 0; border: 1px solid var(--rule); padding: 17px; background: var(--paper); color: var(--accent-deep); font: .87rem/1.5 ui-monospace, SFMono-Regular, monospace; }
.footer { padding: 20px 0 38px; color: var(--muted); font: .72rem ui-monospace, SFMono-Regular, monospace; }
@media (max-width: 820px) {
  .dashboard-intro { display: block; }
  .stats { margin-top: 25px; }
  .filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filter:first-child { grid-column: 1 / -1; }
  .filter-actions { grid-column: 1 / -1; }
}
@media (max-width: 560px) {
  .shell { width: min(100% - 28px, 1120px); }
  .site-header { align-items: flex-start; }
  .header-actions { align-items: flex-end; flex-direction: column; gap: 10px; }
  .main { padding-top: 42px; }
  .form-grid, .filters { grid-template-columns: 1fr; }
  .filter:first-child, .filter-actions { grid-column: auto; }
  .achievement { grid-template-columns: 38px minmax(0, 1fr); gap: 10px; }
  .review-item-heading, .export-boundary { display: block; }
  .review-item-heading .help, .export-actions { display: flex; margin-top: 10px; }
  .export-actions { white-space: normal; }
  .sync-item { display: block; }
  .sync-item-actions { margin-top: 10px; }
  h1 { font-size: 3.25rem; }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { scroll-behavior: auto !important; transition-duration: .01ms !important; animation-duration: .01ms !important; } }
</style>`;

function documentPage(title: string, content: string, options: { scripts?: boolean } = {}): string {
  return `<!doctype html>
<html lang="en" data-theme="system">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><title>${escapeHtml(title)} · Bragger local</title>${THEME_BOOTSTRAP}${STYLES}</head>
<body><div class="shell">${content}</div>${options.scripts === false ? "" : UI_SCRIPT}</body>
</html>`;
}

function header(options: { authenticated?: boolean }): string {
  return `<header class="site-header"><a class="wordmark" href="/">BRAGGER <span>/ LOCAL</span></a>
<div class="header-actions"><label class="theme-control" for="theme-control">Theme
<select id="theme-control" data-theme-control aria-label="Color theme"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
${options.authenticated ? `<form method="post" action="/logout"><button class="quiet-button" type="submit">Log out</button></form>` : ""}</div></header>`;
}

function field(label: string, name: string, value: string, options: { type?: string; required?: boolean; placeholder?: string; help?: string; id?: string } = {}): string {
  const type = options.type ?? "text";
  const id = options.id ?? name;
  const required = options.required ? " required" : "";
  const help = options.help ? `<span class="help" id="help-${escapeHtml(id)}">${escapeHtml(options.help)}</span>` : "";
  return `<div class="field"><label for="${escapeHtml(id)}">${escapeHtml(label)}</label><input id="${escapeHtml(id)}" name="${escapeHtml(name)}" type="${escapeHtml(type)}" value="${inputValue(value)}"${required}${options.placeholder ? ` placeholder="${inputValue(options.placeholder)}"` : ""}${options.help ? ` aria-describedby="help-${escapeHtml(id)}"` : ""}>${help}</div>`;
}

export function renderSetupPage(error?: string): string {
  const content = `${header({})}<main class="main"><div class="narrow"><p class="eyebrow">LOCAL / FIRST RUN</p><h1>Keep the record close.</h1><p class="lede">Create the local owner for this Bragger instance. SQLite stays on this machine and the runtime makes no outbound network requests.</p><section class="panel form-panel" aria-labelledby="setup-heading"><h2 id="setup-heading">Create owner</h2>${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ""}<form method="post" action="/setup"><div class="form-grid">${field("Name", "name", "", { required: true })}${field("Email", "email", "", { type: "email", required: true })}${field("Password", "password", "", { type: "password", required: true, help: "Use at least 12 characters." })}</div><div class="form-actions"><button class="button primary" type="submit">Create local owner</button></div></form></section></div></main><footer class="footer">Offline by default · your database stays where you run it.</footer>`;
  return documentPage("Create local owner", content);
}

export function renderLoginPage(error?: string): string {
  const content = `${header({})}<main class="main"><div class="narrow"><p class="eyebrow">LOCAL / SIGN IN</p><h1>Welcome back to the log.</h1><p class="lede">Sign in to review and shape the achievements stored on this machine.</p><section class="panel form-panel" aria-labelledby="login-heading"><h2 id="login-heading">Sign in</h2>${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ""}<form method="post" action="/login"><div class="form-grid">${field("Email", "email", "", { type: "email", required: true })}${field("Password", "password", "", { type: "password", required: true })}</div><div class="form-actions"><button class="button primary" type="submit">Sign in</button></div></form></section></div></main><footer class="footer">Offline by default · no Google account required.</footer>`;
  return documentPage("Sign in", content);
}

export function renderTokenPage(user: LocalUser, apiToken: string): string {
  const content = `${header({})}<main class="main"><div class="narrow"><p class="eyebrow">LOCAL / READY</p><h1>Your private log is ready.</h1><p class="lede">Welcome, ${escapeHtml(user.name)}. Save this token now if you want an MCP client or script to write to this instance.</p><section class="panel form-panel" aria-labelledby="token-heading"><h2 id="token-heading">Your API token</h2><p class="help">This token is shown once. It is not stored in readable form.</p><div class="token-box" tabindex="0">${escapeHtml(apiToken)}</div><p class="help">Use it as <code>Authorization: Bearer ${escapeHtml(apiToken)}</code>.</p><div class="form-actions"><a class="button primary" href="/">Open dashboard</a></div></section></div></main><footer class="footer">Offline by default · ${escapeHtml(user.email)}</footer>`;
  return documentPage("Local owner ready", content);
}

function renderLinks(achievement: Achievement): string {
  const links = achievement.links.map((link) => {
    const href = safeHref(link.url);
    return href
      ? `<a href="${escapeHtml(href)}" rel="noreferrer noopener">${escapeHtml(link.label || link.url)}</a>`
      : `<span title="Unsafe link omitted">${escapeHtml(link.label || link.url)}</span>`;
  });
  return links.length ? `<div class="achievement-links">${links.join("")}</div>` : "";
}

function editForm(achievement: Achievement): string {
  const links = achievement.links.map((link) => `${link.label} | ${link.url}`).join("\n");
  return `<details class="edit-details"><summary>Edit or delete this achievement</summary><form method="post" action="/achievements/${achievement.id}" data-async data-draft-key="achievement-${achievement.id}" data-draft-mode="edit" data-base-revision="${achievement.revision ?? 0}" data-api="/api/achievements/${achievement.id}" data-method="PATCH"><div class="form-grid">${field("Title", "title", achievement.title, { required: true, id: `title-${achievement.id}` })}<div class="field"><label for="status-${achievement.id}">Status</label><select id="status-${achievement.id}" name="status"><option value="shipped"${selected(achievement.status, "shipped")}>Shipped</option><option value="in-progress"${selected(achievement.status, "in-progress")}>In progress</option><option value="prototype"${selected(achievement.status, "prototype")}>Prototype</option></select></div>${field("Project", "project", achievement.project, { id: `project-${achievement.id}` })}${field("Date", "occurred_on", achievement.occurred_on, { type: "date", id: `date-${achievement.id}` })}<div class="field full"><label for="summary-${achievement.id}">Summary</label><textarea id="summary-${achievement.id}" name="summary" required>${inputValue(achievement.summary)}</textarea></div><div class="field full"><label for="what-${achievement.id}">What I did</label><textarea id="what-${achievement.id}" name="what_i_did">${inputValue(achievement.what_i_did)}</textarea></div><div class="field full"><label for="impact-${achievement.id}">Impact</label><textarea id="impact-${achievement.id}" name="impact">${inputValue(achievement.impact)}</textarea></div>${field("Skills", "skills", achievement.skills.join(", "), { placeholder: "TypeScript, SQLite", id: `skills-${achievement.id}` })}${field("Complexity", "complexity", achievement.complexity, { id: `complexity-${achievement.id}` })}<div class="field full"><label for="links-${achievement.id}">Links</label><textarea id="links-${achievement.id}" name="links" placeholder="Repository | https://example.com">${inputValue(links)}</textarea><span class="help">One link per line, formatted as label | URL.</span></div></div><div class="form-actions"><button class="button primary" type="submit">Save changes</button><span class="help" data-form-status role="status"></span></div></form><form method="post" action="/achievements/${achievement.id}/delete" data-async data-draft-key="achievement-${achievement.id}" data-base-revision="${achievement.revision ?? 0}" data-api="/api/achievements/${achievement.id}" data-method="DELETE"><div class="form-actions"><button class="button danger" type="submit">Delete achievement</button><span class="help">This cannot be undone.</span></div></form></details>`;
}

function renderAchievement(achievement: Achievement, index: number): string {
  const detail = achievement.what_i_did || achievement.impact ? `<p class="achievement-detail">${escapeHtml([achievement.what_i_did, achievement.impact].filter(Boolean).join(" "))}</p>` : "";
  const tags = achievement.skills.length ? `<ul class="tag-list" aria-label="Skills">${achievement.skills.map((skill) => `<li class="tag">${escapeHtml(skill)}</li>`).join("")}</ul>` : "";
  return `<article class="achievement"><div class="achievement-index" aria-hidden="true">${String(index + 1).padStart(2, "0")}</div><div><div class="achievement-meta"><span class="status">${escapeHtml(achievement.status)}</span><span>${escapeHtml(achievement.occurred_on)}</span>${achievement.project ? `<span>${escapeHtml(achievement.project)}</span>` : ""}</div><h3>${escapeHtml(achievement.title)}</h3><p class="achievement-summary">${escapeHtml(achievement.summary)}</p>${detail}${tags}${renderLinks(achievement)}${editForm(achievement)}</div></article>`;
}

function filterForm(filters: DashboardFilters, projects: string[], skills: string[]): string {
  return `<form class="filters" method="get" action="/" role="search"><div class="filter"><label for="query">Find in your log</label><input id="query" name="q" type="search" value="${inputValue(filters.query)}" placeholder="Title or summary"></div><div class="filter"><label for="project">Project</label><select id="project" name="project"><option value="">All projects</option>${projects.map((project) => `<option value="${inputValue(project)}"${selected(filters.project, project)}>${escapeHtml(project)}</option>`).join("")}</select></div><div class="filter"><label for="skill">Skill</label><select id="skill" name="skill"><option value="">All skills</option>${skills.map((skill) => `<option value="${inputValue(skill)}"${selected(filters.skill, skill)}>${escapeHtml(skill)}</option>`).join("")}</select></div><div class="filter"><label for="status">Status</label><select id="status" name="status"><option value="">All statuses</option><option value="shipped"${selected(filters.status, "shipped")}>Shipped</option><option value="in-progress"${selected(filters.status, "in-progress")}>In progress</option><option value="prototype"${selected(filters.status, "prototype")}>Prototype</option></select></div><div class="filter-actions"><button class="button primary" type="submit">Filter</button><a class="button" href="/">Clear</a></div></form>`;
}

function newAchievementForm(): string {
  return `<section class="panel form-panel" aria-labelledby="new-achievement-heading"><h2 id="new-achievement-heading">Add an achievement</h2><p class="help">Capture the useful detail while it is still fresh. Nothing leaves this instance.</p><form method="post" action="/achievements" data-async data-draft-key="new-achievement" data-draft-mode="new" data-api="/api/achievements"><div class="form-grid">${field("Title", "title", "", { required: true, placeholder: "Shipped a safer release pipeline" })}${field("Project", "project", "", { placeholder: "Bragger" })}<div class="field full"><label for="new-summary">Summary</label><textarea id="new-summary" name="summary" required placeholder="What changed, in one resume-ready sentence?"></textarea></div><div class="field full"><label for="new-what">What I did</label><textarea id="new-what" name="what_i_did" placeholder="The technical work you owned"></textarea></div><div class="field full"><label for="new-impact">Impact</label><textarea id="new-impact" name="impact" placeholder="The outcome, metric, or change in confidence"></textarea></div>${field("Skills", "skills", "", { placeholder: "TypeScript, SQLite" })}<div class="field"><label for="new-status">Status</label><select id="new-status" name="status"><option value="shipped">Shipped</option><option value="in-progress">In progress</option><option value="prototype">Prototype</option></select></div>${field("Date", "occurred_on", new Date().toISOString().slice(0, 10), { type: "date" })}${field("Complexity", "complexity", "", { placeholder: "Why this was non-trivial" })}<div class="field full"><label for="new-links">Links</label><textarea id="new-links" name="links" placeholder="Repository | https://example.com"></textarea><span class="help">One link per line, formatted as label | URL.</span></div></div><div class="form-actions"><button class="button primary" type="submit">Save achievement</button><span class="help" data-form-status role="status"></span></div></form></section>`;
}

function syncStatusSection(): string {
  return `<section class="sync-panel" data-sync-status data-sync-state="synced" aria-labelledby="sync-status-heading"><div class="sync-header"><h2 class="sync-heading" id="sync-status-heading">Browser sync <span class="sync-badge" data-sync-label>Synced</span></h2><span class="help">Local-first</span></div><p class="sync-detail" data-sync-detail role="status" aria-live="polite">Checking browser storage and the optional sync endpoint…</p><ul class="sync-list" data-sync-list aria-label="Pending browser changes"></ul></section>`;
}

function reviewQueueSection(): string {
  return `<section class="review-section" data-review-queue aria-labelledby="review-queue-heading"><div class="review-section-header"><p class="eyebrow">LOCAL / NEEDS A DECISION</p><h2 id="review-queue-heading">Review queue</h2><p>Ambiguous entries stay out of exports until you decide where they belong. The suggestions below come from the local classifier and can be approved as work, personal, or diary.</p></div><p class="review-loading" data-review-status role="status">Loading entries that need review…</p><div class="review-list" data-review-list></div><p class="review-empty" data-review-empty hidden>No entries need a decision. New ambiguous entries will appear here.</p><p class="review-error" data-review-error role="alert" hidden></p></section>`;
}

function exportBoundary(): string {
  return `<section class="export-boundary" aria-labelledby="export-boundary-heading"><div><h2 id="export-boundary-heading">Export the approved work log</h2><p>Exports include approved work entries only. Personal and diary records stay in the local database, and anything still in review stays out until you approve it.</p></div><div class="export-actions"><a class="button" href="/api/export?format=resume">Resume text</a><a class="button" href="/api/export?format=linkedin">LinkedIn text</a></div></section>`;
}

export function renderDashboard(model: DashboardViewModel): string {
  const list = model.achievements.length
    ? `<div class="achievement-list">${model.achievements.map(renderAchievement).join("")}</div>`
    : `<div class="empty"><strong>Your log is quiet.</strong>Capture the first useful detail below, then let the record compound.</div>`;
  const content = `${header({ authenticated: true })}<main class="main">${noticeText(model.notice)}${model.error ? `<p class="error" role="alert">${escapeHtml(model.error)}</p>` : ""}<section class="dashboard-intro"><div><p class="eyebrow">LOCAL / WORK LOG</p><h1>Work, kept as it happens.</h1><p class="lede">A private, searchable record of the decisions, releases, and hard-won details you will want later.</p></div><div class="stats"><span class="stat-number">${model.allAchievements.length}</span><span class="stat-label">ACHIEVEMENTS</span></div></section>${syncStatusSection()}${filterForm(model.filters, model.projects, model.skills)}${reviewQueueSection()}${exportBoundary()}<div class="section-heading"><h2>Achievement ledger</h2><p>${model.achievements.length} shown</p></div>${list}<div class="section-heading"><h2>Keep the trail warm</h2></div>${newAchievementForm()}</main><footer class="footer">SQLite local runtime · offline by default · <a href="/health">health</a> · <code>/mcp</code></footer>`;
  return documentPage("Dashboard", content);
}
