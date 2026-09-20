// Kind of entry. Only 'work' shows in the résumé/LinkedIn exports and main dashboard;
// the rest are quarantined to the "Not work" page.
export type Kind = "work" | "personal" | "diary";

export interface Env {
  DB: D1Database;
  // Workers AI binding — used to classify work vs non-work. Optional: absent under local
  // `wrangler dev` (no account binding), where classification falls back to a heuristic.
  AI?: Ai;
  ADMIN_TOKEN: string; // bearer token guarding /admin (scripted provisioning path)
  ADMIN_EMAIL: string; // the one Google email granted admin
  // In-worker Google OAuth (shared client with PersonalBlog-CMS).
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  JWT_SECRET: string; // HS256 key for signing the dashboard session cookie
  SITE_URL?: string; // defaults to https://bragger.online, the OAuth redirect base
  SIGNUP_MODE?: string; // defaults to open for the hosted deployment
  ALLOWLIST_EMAILS?: string; // comma-separated Google emails for allowlist signup
  MCP_OAUTH?: string; // defaults to on; static bearer MCP remains available when off
  CLASSIFIER_PROVIDER?: string; // defaults to workers-ai; heuristic/none avoid Workers AI
  NETWORK_MODE?: string; // online, offline, or restricted; invalid values fail closed
  // LOCAL DEV ONLY: stand-in identity so the dashboard is reachable under `wrangler dev`
  // without a real Google round-trip. Ignored once GOOGLE_CLIENT_ID is set.
  DEV_EMAIL?: string;
}

export interface User {
  id: number;
  name: string;
  email: string;
  blocked: boolean;
  created_at: string;
}

export interface Achievement {
  id: number;
  title: string;
  summary: string;
  what_i_did: string;
  impact: string;
  skills: string[];
  complexity: string;
  project: string;
  links: { label: string; url: string }[];
  status: string;
  occurred_on: string;
  created_at: string;
  kind: Kind;
  // Additive hosted sync metadata. Existing API and MCP consumers can ignore it.
  revision?: number;
  updated_at?: string;
  deleted_at?: string | null;
}

// Shape accepted from the MCP server on create/update.
export interface AchievementInput {
  title: string;
  summary: string;
  what_i_did?: string;
  impact?: string;
  skills?: string[];
  complexity?: string;
  project?: string;
  links?: { label: string; url: string }[];
  status?: string;
  occurred_on?: string;
}
