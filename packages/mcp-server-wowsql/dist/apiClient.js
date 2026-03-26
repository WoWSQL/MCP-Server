const API_PREFIX = "/api/v1";
export async function wowsqlFetch(ctx, path, init = {}) {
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
export async function listProjects(ctx) {
    const r = await wowsqlFetch(ctx, `${API_PREFIX}/projects/`, { method: "GET" });
    if (!r.ok) {
        throw new Error(`list_projects failed: ${r.status} ${await r.text()}`);
    }
    return r.json();
}
export async function getProject(ctx, slug) {
    const r = await wowsqlFetch(ctx, `${API_PREFIX}/projects/${encodeURIComponent(slug)}`, {
        method: "GET",
    });
    if (!r.ok) {
        throw new Error(`get_project failed: ${r.status} ${await r.text()}`);
    }
    return r.json();
}
export async function listTables(ctx) {
    const r = await wowsqlFetch(ctx, `${API_PREFIX}/db/tables`, { method: "GET" });
    if (!r.ok) {
        throw new Error(`list_tables failed: ${r.status} ${await r.text()}`);
    }
    return r.json();
}
export async function executeSql(ctx, query) {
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
export async function searchDocs(ctx, q) {
    const path = `${API_PREFIX}/docs/search?q=${encodeURIComponent(q)}`;
    const r = await wowsqlFetch(ctx, path, { method: "GET" });
    if (!r.ok) {
        throw new Error(`search_docs failed: ${r.status} ${await r.text()}`);
    }
    return r.json();
}
export async function listBuckets(ctx, slug) {
    const r = await wowsqlFetch(ctx, `${API_PREFIX}/storage/projects/${encodeURIComponent(slug)}/buckets`, { method: "GET" });
    if (!r.ok) {
        throw new Error(`list_buckets failed: ${r.status} ${await r.text()}`);
    }
    return r.json();
}
/** Block obvious mutating SQL when read-only mode is on */
export function assertReadOnlySql(query) {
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
            throw new Error(`read_only mode: mutating SQL is disabled. Blocked pattern: ${b.trim()}`);
        }
    }
}
