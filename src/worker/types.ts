export interface Env {
  DB: D1Database;
  ADMIN_TOKEN: string; // bearer token guarding /admin (scripted provisioning path)
  ADMIN_EMAIL: string; // the one Google email granted admin
  // In-worker Google OAuth (shared client with PersonalBlog-CMS).
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  JWT_SECRET: string; // HS256 key for signing the dashboard session cookie
  SITE_URL: string; // e.g. "https://bragtracker.akhileshthykkat.in" — OAuth redirect base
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
