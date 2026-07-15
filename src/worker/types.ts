export interface Env {
  DB: D1Database;
  SESSION_SECRET: string; // HMAC key for dashboard session cookies
  ADMIN_TOKEN: string; // bearer token guarding /admin (user provisioning)
}

export interface User {
  id: number;
  name: string;
  email: string;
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
