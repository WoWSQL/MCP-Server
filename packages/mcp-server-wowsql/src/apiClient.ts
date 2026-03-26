const API_PREFIX = "/api/v1";

export interface WowSqlClientContext {
  apiBase: string;
  authorization: string | undefined;
  /** Resolved project slug (from URL or JWT; caller resolves). */
  projectSlug: string | null;
}

export async function wowsqlFetch(
  ctx: WowSqlClientContext,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const base = ctx.apiBase.replace(/\/$/, "");
  const url = path.startsWith("http") ? path : `${base}${path.startsWith("/") ? "" : "/"}${path}`;
  const headers = new Headers(init.headers);
  if (ctx.authorization) {
    headers.set("Authorization", ctx.authorization);
  }
  if (ctx.projectSlug) {
    headers.set("X-Project-Slug", ctx.projectSlug);
  }
  return fetch(url, { ...init, headers });
}

export async function listProjects(ctx: WowSqlClientContext): Promise<unknown> {
  const r = await wowsqlFetch(ctx, `${API_PREFIX}/projects/`, { method: "GET" });
  if (!r.ok) {
    throw new Error(`list_projects failed: ${r.status} ${await r.text()}`);
  }
  return r.json();
}

export async function getProject(ctx: WowSqlClientContext, slug: string): Promise<unknown> {
  const r = await wowsqlFetch(ctx, `${API_PREFIX}/projects/${encodeURIComponent(slug)}`, {
    method: "GET",
  });
  if (!r.ok) {
    throw new Error(`get_project failed: ${r.status} ${await r.text()}`);
  }
  return r.json();
}

export async function listTables(ctx: WowSqlClientContext): Promise<unknown> {
  const r = await wowsqlFetch(ctx, `${API_PREFIX}/db/tables`, { method: "GET" });
  if (!r.ok) {
    throw new Error(`list_tables failed: ${r.status} ${await r.text()}`);
  }
  return r.json();
}

export async function executeSql(
  ctx: WowSqlClientContext,
  query: string
): Promise<unknown> {
  const r = await wowsqlFetch(ctx, `${API_PREFIX}/db/execute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  if (!r.ok) {
    throw new Error(`execute_sql failed: ${r.status} ${await r.text()}`);
  }
  return r.json();
}

export async function searchDocs(ctx: WowSqlClientContext, q: string): Promise<unknown> {
  const path = `${API_PREFIX}/docs/search?q=${encodeURIComponent(q)}`;
  const r = await wowsqlFetch(ctx, path, { method: "GET" });
  if (!r.ok) {
    throw new Error(`search_docs failed: ${r.status} ${await r.text()}`);
  }
  return r.json();
}

export async function listBuckets(ctx: WowSqlClientContext, slug: string): Promise<unknown> {
  const r = await wowsqlFetch(
    ctx,
    `${API_PREFIX}/storage/projects/${encodeURIComponent(slug)}/buckets`,
    { method: "GET" }
  );
  if (!r.ok) {
    throw new Error(`list_buckets failed: ${r.status} ${await r.text()}`);
  }
  return r.json();
}

/** Block obvious mutating SQL when read-only mode is on */
export function assertReadOnlySql(query: string): void {
  const upper = query.trim().toUpperCase();
  const blocked = [
    "INSERT ",
    "UPDATE ",
    "DELETE ",
    "DROP ",
    "CREATE ",
    "ALTER ",
    "TRUNCATE ",
    "GRANT ",
    "REVOKE ",
  ];
  for (const b of blocked) {
    if (upper.includes(b)) {
      throw new Error(
        `read_only mode: mutating SQL is disabled. Blocked pattern: ${b.trim()}`
      );
    }
  }
}
