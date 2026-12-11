// One-way import from Todoist (API v1). Todoist stays her personal tool.
// Docs: https://developer.todoist.com/api/v1/
import { HttpError } from "./http";
import { todoistRepeat } from "./org";

const BASE = "https://api.todoist.com/api/v1";

async function getAll(token: string, path: string): Promise<any[]> {
  const out: any[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 20; page++) {
    const url = new URL(BASE + path);
    url.searchParams.set("limit", "200");
    if (cursor) url.searchParams.set("cursor", cursor);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401 || res.status === 403) throw new HttpError(400, "Todoist did not accept the token");
    if (!res.ok) throw new HttpError(502, "Todoist is not responding");
    const body: any = await res.json();
    if (Array.isArray(body)) return body;
    out.push(...(body.results ?? []));
    cursor = body.next_cursor ?? null;
    if (!cursor) break;
  }
  return out;
}

export async function listProjects(token: string): Promise<{ id: string; name: string }[]> {
  const projects = await getAll(token, "/projects");
  return projects.map((p) => ({ id: String(p.id), name: String(p.name).slice(0, 60) }));
}

export interface TodoistTask {
  id: string; parentId: string | null; title: string; notes: string; due: string | null;
  priority: number; labels: string[]; repeat: string | null; order: number;
}

export async function listTasks(token: string, projectId: string): Promise<TodoistTask[]> {
  const tasks = await getAll(token, `/tasks?project_id=${encodeURIComponent(projectId)}`);
  return tasks.map((t) => ({
    id: String(t.id),
    parentId: t.parent_id ? String(t.parent_id) : null,
    title: String(t.content ?? "").slice(0, 200),
    notes: String(t.description ?? "").slice(0, 2000),
    due: typeof t.due?.date === "string" ? t.due.date.slice(0, 10) : null,
    // Todoist: 4 = most urgent (p1) … 1 = normal (p4). Ours: 1 = most urgent … 4 = normal.
    priority: [1, 2, 3, 4].includes(Number(t.priority)) ? 5 - Number(t.priority) : 4,
    labels: Array.isArray(t.labels) ? t.labels.filter((l: unknown) => typeof l === "string").slice(0, 8) : [],
    repeat: t.due?.is_recurring ? todoistRepeat(t.due?.string) : null,
    order: Number(t.child_order ?? t.order ?? 0),
  }));
}
