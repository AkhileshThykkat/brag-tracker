export interface Env {
  DB: D1Database;
  ADMIN_TOKEN: string; // bearer token guarding /admin (scripted provisioning path)
  // Cloudflare Access (Zero Trust) — dashboard identity via Google, verified in-Worker.
  ACCESS_TEAM_DOMAIN: string; // e.g. "yourteam.cloudflareaccess.com" — used for JWKS + iss
  ACCESS_AUD: string; // Access application AUD tag (from the Zero Trust dashboard)
  ADMIN_EMAIL: string; // the one Google email granted admin
  // LOCAL DEV ONLY: stand-in identity when Access isn't configured, so the dashboard is
  // reachable under `wrangler dev`. Ignored entirely once ACCESS_TEAM_DOMAIN is set.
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
