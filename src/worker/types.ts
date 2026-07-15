export interface Env {
  DB: D1Database;
  API_TOKEN: string;
  DASHBOARD_PASSWORD: string;
  SESSION_SECRET: string;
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
