const API_PREFIX = "/api/v1";
export async function wowsqlFetch(ctx, path, init = {}) {
    const base = ctx.apiBase.replace(/\/$/, "");
    const url = path.startsWith("http") ? path : `${base}${path.startsWith("/") ? "" : "/"}${path}`;
    const headers = new Headers(init.headers);
    if (ctx.authorization) {
        headers.set("Authorization", ctx.authorization);
        const token = ctx.authorization.replace(/^Bearer\s+/i, "");
        if (token) {
            headers.set("apikey", token);
        }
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
export async function getDocPage(ctx, sectionSlug, pageSlug) {
    const path = `${API_PREFIX}/docs/by-slug/${encodeURIComponent(sectionSlug)}/${encodeURIComponent(pageSlug)}`;
    const r = await wowsqlFetch(ctx, path, { method: "GET" });
    if (!r.ok) {
        throw new Error(`get_doc failed: ${r.status} ${await r.text()}`);
    }
    return r.json();
}
export async function logMcpActivity(ctx, projectSlug, payload) {
    try {
        const r = await wowsqlFetch(ctx, `${API_PREFIX}/projects/${encodeURIComponent(projectSlug)}/mcp-activity/events`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        // Best-effort: non-OK responses are ignored so MCP traffic is never blocked.
        if (!r.ok) {
            return;
        }
    }
    catch {
        // Network/auth failures must not break MCP tools or HTTP handlers.
    }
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
