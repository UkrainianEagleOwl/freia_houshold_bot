const SECURITY_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS },
  });
}

export function error(status: number, message: string): Response {
  return json({ error: message }, status);
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
}

export function str(v: unknown, _field: string, max: number, required = true): string {
  if (v === undefined || v === null || v === "") {
    if (required) throw new HttpError(400, "Please fill in all fields");
    return "";
  }
  if (typeof v !== "string") throw new HttpError(400, "Please fill in all fields");
  const s = v.trim();
  if (required && !s) throw new HttpError(400, "Please fill in all fields");
  if (s.length > max) throw new HttpError(400, "Text is too long");
  return s;
}

export { SECURITY_HEADERS };
