// Organisation helpers: priorities, labels, areas, repeating tasks and reminders.
import { HttpError } from "./http";

export const AREA_COLORS = ["peach", "honey", "mint", "sky", "lilac", "rose", "sand"];
export const MAX_LABELS = 8;

export function parsePriority(v: unknown): number {
  const n = Number(v);
  if (![1, 2, 3, 4].includes(n)) throw new HttpError(400, "Unknown priority");
  return n;
}

export function parseLabels(v: unknown): string {
  if (v === undefined || v === null || v === "") return "[]";
  if (!Array.isArray(v)) throw new HttpError(400, "Please fill in all fields");
  const out: string[] = [];
  for (const raw of v) {
    if (typeof raw !== "string") continue;
    const s = raw.trim().replace(/^#+/, "").replace(/\s+/g, "_").slice(0, 24);
    if (s && !out.includes(s.toLowerCase())) out.push(s.toLowerCase());
  }
  if (out.length > MAX_LABELS) throw new HttpError(400, "Too many labels");
  return JSON.stringify(out);
}

const SIMPLE = ["daily", "weekly", "monthly", "yearly"];
/** Repeat rule: daily | weekly | monthly | yearly | days:N | weeks:N | months:N (N 1..365) */
export function parseRepeat(v: unknown): string | null {
  if (v === undefined || v === null || v === "" || v === "none") return null;
  if (typeof v !== "string") throw new HttpError(400, "Unknown repeat");
  if (SIMPLE.includes(v)) return v;
  const m = v.match(/^(days|weeks|months):(\d{1,3})$/);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 365) return `${m[1]}:${Number(m[2])}`;
  throw new HttpError(400, "Unknown repeat");
}

export function parseRemind(v: unknown): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 1_600_000_000_000 || n > 4_000_000_000_000) throw new HttpError(400, "Bad reminder time");
  return Math.floor(n);
}

export function parseToday(v: unknown): string {
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  return new Date().toISOString().slice(0, 10);
}

function addDays(d: Date, n: number) { d.setUTCDate(d.getUTCDate() + n); }
function addMonths(d: Date, n: number) {
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
}
function step(d: Date, rule: string) {
  if (rule === "daily") addDays(d, 1);
  else if (rule === "weekly") addDays(d, 7);
  else if (rule === "monthly") addMonths(d, 1);
  else if (rule === "yearly") addMonths(d, 12);
  else {
    const [kind, n] = rule.split(":");
    if (kind === "days") addDays(d, Number(n));
    else if (kind === "weeks") addDays(d, 7 * Number(n));
    else addMonths(d, Number(n));
  }
}

/** Next due date after finishing a repeating task. Always lands after "today". */
export function nextDue(due: string | null, rule: string, today: string): string {
  const d = new Date((due ?? today) + "T00:00:00Z");
  let guard = 0;
  do { step(d, rule); } while (d.toISOString().slice(0, 10) <= today && ++guard < 1000);
  return d.toISOString().slice(0, 10);
}

/** Days between two YYYY-MM-DD dates (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}

/** Understands the most common Todoist repeat phrases (English). Anything else is left non-repeating. */
export function todoistRepeat(s: string | undefined | null): string | null {
  if (!s) return null;
  const x = s.toLowerCase().trim();
  if (/^(every day|daily)$/.test(x)) return "daily";
  if (/^(every week|weekly)$/.test(x)) return "weekly";
  if (/^(every month|monthly)$/.test(x)) return "monthly";
  if (/^(every year|yearly|annually)$/.test(x)) return "yearly";
  const m = x.match(/^every (\d{1,3}) (day|week|month)s?$/);
  if (m) return `${m[2]}s:${Number(m[1])}`;
  return null;
}
