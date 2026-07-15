import type { Achievement } from "../types";

// Resume: one tight bullet per achievement. Summary leads; impact appended when present.
export function toResumeBullets(items: Achievement[]): string {
  if (items.length === 0) return "No achievements yet.";
  return items
    .map((a) => {
      let line = a.summary.trim().replace(/\.$/, "");
      if (a.impact.trim()) line += `; ${a.impact.trim().replace(/\.$/, "")}`;
      const skills = a.skills.slice(0, 6).join(", ");
      if (skills) line += ` (${skills})`;
      return `• ${line}.`;
    })
    .join("\n");
}

// LinkedIn: a short narrative blurb per achievement, divider-separated.
export function toLinkedIn(items: Achievement[]): string {
  if (items.length === 0) return "No achievements yet.";
  return items
    .map((a) => {
      const parts: string[] = [];
      parts.push(`🚀 ${a.title.trim()}`);
      parts.push("");
      parts.push(a.summary.trim());
      if (a.what_i_did.trim()) parts.push("", a.what_i_did.trim());
      if (a.impact.trim()) parts.push("", `Impact: ${a.impact.trim()}`);
      if (a.skills.length) parts.push("", a.skills.map((s) => `#${s.replace(/\s+/g, "")}`).join(" "));
      return parts.join("\n");
    })
    .join("\n\n––––––––––\n\n");
}

export function exportAs(format: string, items: Achievement[]): string {
  return format === "linkedin" ? toLinkedIn(items) : toResumeBullets(items);
}
