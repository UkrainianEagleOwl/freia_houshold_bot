// Minimal iCalendar (.ics) reader: events, time zones and the common repeat rules.
// Enough for Google Calendar's "secret address in iCal format".

export interface CalEvent { title: string; start: number; end: number; allDay: boolean; }

interface Prop { name: string; params: Record<string, string>; value: string; }
interface Wall { y: number; mo: number; d: number; h: number; mi: number; s: number; }
interface Raw {
  uid: string; title: string; start: Wall; end: Wall | null; durMs: number | null; allDay: boolean; tz: string | null;
  rrule: Record<string, string> | null; exdates: Set<string>; recurrenceId: string | null; cancelled: boolean;
}

function unfold(text: string): string[] {
  return text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}
function parseProp(line: string): Prop | null {
  const colon = findColon(line);
  if (colon < 0) return null;
  const [name, ...rest] = line.slice(0, colon).split(";");
  const params: Record<string, string> = {};
  for (const p of rest) { const i = p.indexOf("="); if (i > 0) params[p.slice(0, i).toUpperCase()] = p.slice(i + 1).replace(/^"|"$/g, ""); }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}
function findColon(line: string): number {
  let q = false;
  for (let i = 0; i < line.length; i++) { if (line[i] === '"') q = !q; else if (line[i] === ":" && !q) return i; }
  return -1;
}
const unescape = (v: string) => v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();

function parseWall(v: string): { wall: Wall; utc: boolean; dateOnly: boolean } | null {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
  if (!m) return null;
  return {
    wall: { y: +m[1], mo: +m[2], d: +m[3], h: +(m[4] ?? 0), mi: +(m[5] ?? 0), s: +(m[6] ?? 0) },
    utc: !!m[7], dateOnly: !m[4],
  };
}
function parseDuration(v: string): number | null {
  const m = v.match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  const ms = (((+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * 24 + +(m[4] ?? 0)) * 60 + +(m[5] ?? 0)) * 60000 + +(m[6] ?? 0) * 1000;
  return m[1] === "-" ? -ms : ms;
}

// Wall-clock time in a time zone -> UTC ms (uses the runtime's time zone database).
const fmtCache = new Map<string, Intl.DateTimeFormat>();
function tzOffsetMs(utcMs: number, tz: string): number {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    fmtCache.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs;
}
function wallToUtc(w: Wall, tz: string | null, utc: boolean): number {
  const naive = Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s);
  if (utc || !tz) return naive;
  try {
    let guess = naive - tzOffsetMs(naive, tz);
    guess = naive - tzOffsetMs(guess, tz);
    return guess;
  } catch {
    return naive; // unknown time zone name: treat as UTC
  }
}
const wallKey = (w: Wall) => `${w.y}${String(w.mo).padStart(2, "0")}${String(w.d).padStart(2, "0")}T${String(w.h).padStart(2, "0")}${String(w.mi).padStart(2, "0")}`;
const wallDate = (w: Wall) => new Date(Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s));
const toWall = (d: Date): Wall => ({ y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() });

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** Occurrence start times (as wall clock) of a repeating event, up to `untilWall`. */
function expand(ev: Raw, rangeEndUtc: number): Wall[] {
  const r = ev.rrule!;
  const freq = r.FREQ, interval = Math.max(1, +(r.INTERVAL ?? 1));
  const count = r.COUNT ? +r.COUNT : Infinity;
  let until = Infinity;
  if (r.UNTIL) { const u = parseWall(r.UNTIL); if (u) until = wallToUtc(u.wall, u.dateOnly ? ev.tz : null, u.utc) + (u.dateOnly ? 86399000 : 0); }
  const byDay = r.BYDAY ? r.BYDAY.split(",").map((x) => { const m = x.match(/^([+-]?\d+)?([A-Z]{2})$/); return m ? { n: m[1] ? +m[1] : 0, wd: DAYS.indexOf(m[2]) } : null; }).filter(Boolean) as { n: number; wd: number }[] : [];
  const byMonthDay = r.BYMONTHDAY ? r.BYMONTHDAY.split(",").map(Number) : [];
  const out: Wall[] = [];
  const start = wallDate(ev.start);
  let produced = 0;
  const push = (d: Date) => {
    if (d < start) return true;
    const w = toWall(d);
    const t = wallToUtc(w, ev.tz, false);
    if (t > until || t > rangeEndUtc || produced >= count) return false;
    produced++;
    out.push(w);
    return true;
  };
  for (let i = 0; i < 2000; i++) {
    const base = new Date(start);
    if (freq === "DAILY") { base.setUTCDate(base.getUTCDate() + i * interval); if (!push(base)) break; }
    else if (freq === "WEEKLY") {
      base.setUTCDate(base.getUTCDate() + i * 7 * interval);
      const days = byDay.length ? byDay.map((b) => b.wd) : [start.getUTCDay()];
      const weekStart = new Date(base); weekStart.setUTCDate(base.getUTCDate() - ((base.getUTCDay() + 6) % 7)); // Monday
      let go = true;
      for (const wd of [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))) {
        const d = new Date(weekStart); d.setUTCDate(weekStart.getUTCDate() + ((wd + 6) % 7));
        if (!push(d)) { go = false; break; }
      }
      if (!go) break;
    } else if (freq === "MONTHLY" || freq === "YEARLY") {
      const months = freq === "MONTHLY" ? i * interval : i * 12 * interval;
      const y = start.getUTCFullYear(), m = start.getUTCMonth() + months;
      const first = new Date(Date.UTC(y, m, 1, start.getUTCHours(), start.getUTCMinutes(), start.getUTCSeconds()));
      const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      const cands: Date[] = [];
      if (byDay.length && freq === "MONTHLY") {
        for (const b of byDay) {
          const all: number[] = [];
          for (let d = 1; d <= last; d++) if (new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), d)).getUTCDay() === b.wd) all.push(d);
          const pick = b.n === 0 ? all : [b.n > 0 ? all[b.n - 1] : all[all.length + b.n]].filter(Boolean);
          for (const d of pick) { const c = new Date(first); c.setUTCDate(d); cands.push(c); }
        }
      } else {
        const days = byMonthDay.length ? byMonthDay.map((d) => (d < 0 ? last + d + 1 : d)) : [start.getUTCDate()];
        for (const d of days) if (d >= 1 && d <= last) { const c = new Date(first); c.setUTCDate(d); cands.push(c); }
      }
      let go = true;
      for (const c of cands.sort((a, b) => +a - +b)) if (!push(c)) { go = false; break; }
      if (!go) break;
    } else {
      push(start); break; // unsupported rule: show the first one only
    }
    if (out.length > 500) break;
  }
  return out;
}

export function parseIcs(text: string, fromUtc: number, toUtc: number): CalEvent[] {
  const raws: Raw[] = [];
  let cur: Partial<Raw> & { props?: Prop[] } | null = null;
  for (const line of unfold(text)) {
    if (line === "BEGIN:VEVENT") { cur = { props: [] }; continue; }
    if (line === "END:VEVENT" && cur) {
      const get = (n: string) => cur!.props!.find((p) => p.name === n);
      const ds = get("DTSTART"); const s = ds && parseWall(ds.value);
      if (s) {
        const de = get("DTEND"); const e = de && parseWall(de.value);
        const du = get("DURATION");
        const rr = get("RRULE");
        const ex = new Set<string>();
        for (const p of cur.props!.filter((p) => p.name === "EXDATE")) for (const v of p.value.split(",")) { const w = parseWall(v); if (w) ex.add(wallKey(w.wall)); }
        const rid = get("RECURRENCE-ID"); const ridW = rid && parseWall(rid.value);
        raws.push({
          uid: get("UID")?.value ?? Math.random().toString(),
          title: unescape(get("SUMMARY")?.value ?? "(без назви)").slice(0, 200),
          start: s.wall, end: e ? e.wall : null, durMs: du ? parseDuration(du.value) : null,
          allDay: s.dateOnly, tz: s.utc ? null : (ds!.params.TZID ?? null),
          rrule: rr ? Object.fromEntries(rr.value.split(";").map((kv) => kv.split("=")).map(([k, v]) => [k.toUpperCase(), v])) : null,
          exdates: ex, recurrenceId: ridW ? wallKey(ridW.wall) : null,
          cancelled: (get("STATUS")?.value ?? "").toUpperCase() === "CANCELLED",
        });
        (raws[raws.length - 1] as any).utc = s.utc;
      }
      cur = null; continue;
    }
    if (cur) { const p = parseProp(line); if (p) cur.props!.push(p); }
  }

  const overrides = new Set(raws.filter((r) => r.recurrenceId).map((r) => `${r.uid}|${r.recurrenceId}`));
  const out: CalEvent[] = [];
  for (const r of raws) {
    if (r.cancelled) continue;
    const utc = (r as any).utc as boolean;
    const startUtc0 = r.allDay ? Date.UTC(r.start.y, r.start.mo - 1, r.start.d) : wallToUtc(r.start, r.tz, utc);
    let dur: number;
    if (r.end) dur = (r.allDay ? Date.UTC(r.end.y, r.end.mo - 1, r.end.d) : wallToUtc(r.end, r.tz, utc)) - startUtc0;
    else dur = r.durMs ?? (r.allDay ? 86400000 : 0);
    const starts = r.rrule && !r.recurrenceId ? expand(r, toUtc) : [r.start];
    for (const w of starts) {
      if (r.rrule && !r.recurrenceId && (r.exdates.has(wallKey(w)) || overrides.has(`${r.uid}|${wallKey(w)}`))) continue;
      const st = r.allDay ? Date.UTC(w.y, w.mo - 1, w.d) : wallToUtc(w, r.tz, utc && !r.rrule);
      const en = st + Math.max(0, dur);
      if (en < fromUtc || st > toUtc) continue;
      out.push({ title: r.title, start: st, end: en, allDay: r.allDay });
    }
  }
  return out.sort((a, b) => a.start - b.start).slice(0, 500);
}
