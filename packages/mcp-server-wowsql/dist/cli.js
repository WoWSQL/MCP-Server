#!/usr/bin/env node
import { config as loadEnv } from "dotenv";
import cors from "cors";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { requireBearerAuth } from "@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js";
import { getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/sdk/server/auth/router.js";
const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = join(__dirname, "..");
loadEnv({ path: join(pkgRoot, ".env") });
// override: local secrets / per-machine API URL must win over `.env`
loadEnv({ path: join(pkgRoot, ".env.local"), override: true });
loadEnv();
import express from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { parseMcpQuery } from "./options.js";
import { createWowSqlMcpServer } from "./serverFactory.js";
import { createWowSqlMcpTokenVerifier } from "./auth/verifyToken.js";
import { emitMcpActivity, requestIp } from "./mcpActivityLogger.js";
/**
 * Node `fetch` to `http://localhost:PORT` often stalls on Windows (IPv6 ::1 vs server on IPv4).
 * Use this for server-side proxy + token verification only; PRM `issuer` stays as configured.
 */
function upstreamOriginForNodeFetch(url) {
    const s = url.replace(/\/$/, "");
    try {
        const u = new URL(s);
        if (u.hostname === "localhost") {
            u.hostname = "127.0.0.1";
        }
        return u.toString().replace(/\/$/, "");
    }
    catch {
        return s;
    }
}
const apiBaseEnv = process.env.WOWSQL_API_BASE?.trim() || "https://api.wowsql.com";
/** Base URL for this process to call the API (localhost → 127.0.0.1). */
const apiBase = upstreamOriginForNodeFetch(apiBaseEnv);
/** Issuer string in PRM / metadata (unchanged hostname so it matches browser expectations). */
const oauthIssuer = process.env.WOWSQL_OAUTH_ISSUER_URL?.trim()?.replace(/\/$/, "") ||
    apiBaseEnv.replace(/\/$/, "");
/** Same issuer origin, forced to IPv4 loopback for reliable Node fetch. */
const oauthIssuerUpstream = upstreamOriginForNodeFetch(oauthIssuer);
const port = Number(process.env.PORT || process.env.MCP_PORT || "8787");
const host = process.env.MCP_HOST || "0.0.0.0";
/** Optional fixed public origin (e.g. behind reverse proxy). If unset, PRM + 401 use Host header. */
const publicOriginEnv = process.env.MCP_PUBLIC_URL?.replace(/\/$/, "");
const allowUnauthenticated = process.env.MCP_ALLOW_UNAUTHENTICATED === "true" ||
    process.env.MCP_ALLOW_UNAUTHENTICATED === "1";
const app = createMcpExpressApp({ host });
app.use(cors({ origin: true, credentials: true }));
/** Minimal AS fields when upstream is unreachable; endpoints are filled by rewriteAuthorizationServerMetadataJson. */
function fallbackAuthorizationServerMetadataJson() {
    return {
        issuer: oauthIssuer,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
        scopes_supported: ["mcp:read", "mcp:write", "openid", "profile"],
    };
}
function getMcpOriginFromRequest(req) {
    if (publicOriginEnv)
        return publicOriginEnv;
    const proto = req.headers["x-forwarded-proto"] || "http";
    const hostHeader = req.headers.host || `127.0.0.1:${port}`;
    return `${proto}://${hostHeader}`;
}
/**
 * Cursor/Electron often fails "fetch" to localhost:8000; point OAuth at this MCP host and proxy to WOWSQL_API_BASE.
 */
function rewriteAuthorizationServerMetadataJson(data, mcpOrigin) {
    return {
        ...data,
        issuer: oauthIssuer,
        authorization_endpoint: `${mcpOrigin}/api/v1/auth/oauth/mcp/authorize`,
        token_endpoint: `${mcpOrigin}/api/v1/auth/oauth/mcp/token`,
        registration_endpoint: `${mcpOrigin}/register`,
    };
}
/**
 * Cursor (and some MCP clients) resolve OAuth against the MCP origin (e.g. localhost:8787),
 * not the API in PRM. Proxy AS metadata + DCR to the real authorization server.
 *
 * Also: if the MCP URL is `http://host/mcp/` (trailing slash), URL resolution yields
 * `http://host/mcp/.well-known/oauth-authorization-server` — register those paths too.
 */
async function proxyAuthorizationServerMetadata(req, res) {
    const mcpOrigin = getMcpOriginFromRequest(req);
    const url = `${oauthIssuerUpstream}/.well-known/oauth-authorization-server`;
    try {
        const r = await fetch(url, {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(10_000),
        });
        const text = await r.text();
        if (r.status === 404) {
            // eslint-disable-next-line no-console
            console.warn(`[wowsql-mcp] AS metadata 404 from ${url}; serving fallback (set WOWSQL_API_BASE to your API)`);
            res
                .type("application/json")
                .json(rewriteAuthorizationServerMetadataJson(fallbackAuthorizationServerMetadataJson(), mcpOrigin));
            return;
        }
        if (!r.ok) {
            res
                .status(r.status)
                .type(r.headers.get("content-type") || "application/json")
                .send(text);
            return;
        }
        let data;
        try {
            data = JSON.parse(text);
        }
        catch {
            res.status(502).json({
                error: "server_error",
                error_description: "Invalid JSON from authorization server",
            });
            return;
        }
        res
            .type("application/json")
            .json(rewriteAuthorizationServerMetadataJson(data, mcpOrigin));
    }
    catch (e) {
        console.error("[wowsql-mcp] OAuth AS metadata proxy failed:", e);
        res
            .type("application/json")
            .json(rewriteAuthorizationServerMetadataJson(fallbackAuthorizationServerMetadataJson(), mcpOrigin));
    }
}
async function proxyDynamicClientRegistration(req, res) {
    const tryUrls = [
        `${oauthIssuerUpstream}/register`,
        `${oauthIssuerUpstream}/api/v1/auth/oauth/mcp/register`,
    ];
    let lastStatus = 404;
    let lastText = "";
    let lastType = "application/json";
    try {
        for (const url of tryUrls) {
            const r = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify(req.body ?? {}),
                signal: AbortSignal.timeout(30_000),
            });
            lastStatus = r.status;
            lastText = await r.text();
            lastType = r.headers.get("content-type") || "application/json";
            if (r.status !== 404) {
                res.status(r.status).type(lastType).send(lastText);
                return;
            }
        }
        res.status(lastStatus).type(lastType).send(lastText);
    }
    catch (e) {
        console.error("[wowsql-mcp] OAuth DCR proxy failed:", e);
        res.status(502).json({
            error: "server_error",
            error_description: `Could not reach authorization server at ${oauthIssuer}`,
        });
    }
}
const urlencodedToken = express.urlencoded({ extended: false });
/** Browser opens this URL; proxy so the client only talks to the MCP port (8787). */
async function proxyOAuthAuthorize(req, res) {
    const target = new URL(`${oauthIssuerUpstream}/api/v1/auth/oauth/mcp/authorize`);
    for (const [k, v] of Object.entries(req.query)) {
        if (typeof v === "string")
            target.searchParams.set(k, v);
        else if (Array.isArray(v))
            v.forEach((x) => target.searchParams.append(k, String(x)));
    }
    try {
        const r = await fetch(target, {
            method: "GET",
            redirect: "manual",
            headers: { Accept: "text/html,application/json" },
            signal: AbortSignal.timeout(120_000),
        });
        const loc = r.headers.get("location");
        if (r.status >= 300 && r.status < 400 && loc) {
            res.redirect(r.status, loc);
            return;
        }
        const buf = Buffer.from(await r.arrayBuffer());
        res
            .status(r.status)
            .type(r.headers.get("content-type") || "text/html")
            .send(buf);
    }
    catch (e) {
        console.error("[wowsql-mcp] oauth authorize proxy:", e);
        res.status(502).json({
            error: "server_error",
            error_description: `Authorize proxy failed (is FastAPI running at ${oauthIssuer}?): ${String(e)}`,
        });
    }
}
/** Token endpoint; proxy so Cursor does not fetch localhost:8000 directly (Electron fetch issues). */
async function proxyOAuthToken(req, res) {
    const raw = (req.body ?? {});
    const body = new URLSearchParams(raw).toString();
    try {
        const r = await fetch(`${oauthIssuerUpstream}/api/v1/auth/oauth/mcp/token`, {
            method: "POST",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                Accept: "application/json",
            },
            body,
            // Token exchange + DB can exceed 60s under load; Cursor may wait on this hop.
            signal: AbortSignal.timeout(180_000),
        });
        const text = await r.text();
        res
            .status(r.status)
            .type(r.headers.get("content-type") || "application/json")
            .send(text);
    }
    catch (e) {
        console.error("[wowsql-mcp] oauth token proxy:", e);
        res.status(502).json({
            error: "server_error",
            error_description: `Token proxy failed (is FastAPI running? try WOWSQL_API_BASE=http://127.0.0.1:PORT): ${String(e)}`,
        });
    }
}
/**
 * @modelcontextprotocol/sdk discoverAuthorizationServerMetadata uses RFC 8414 path-aware URLs:
 * `/.well-known/oauth-authorization-server${pathname}` when the AS URL has a path (e.g. /mcp).
 */
app.get("/.well-known/oauth-authorization-server", proxyAuthorizationServerMetadata);
app.get("/.well-known/oauth-authorization-server/mcp", proxyAuthorizationServerMetadata);
app.get("/mcp/.well-known/oauth-authorization-server", proxyAuthorizationServerMetadata);
// Do not add a second express.json() here — createMcpExpressApp() already uses express.json() globally;
// a duplicate parser causes "stream is not readable" on POST /register.
app.post("/register", proxyDynamicClientRegistration);
app.post("/mcp/register", proxyDynamicClientRegistration);
app.get("/api/v1/auth/oauth/mcp/authorize", proxyOAuthAuthorize);
app.post("/api/v1/auth/oauth/mcp/token", urlencodedToken, proxyOAuthToken);
/** RFC 9728 PRM URL — matches how the client reached us (localhost vs 127.0.0.1 vs public URL). */
function getProtectedResourceMetadataUrlForRequest(req) {
    if (publicOriginEnv) {
        return getOAuthProtectedResourceMetadataUrl(new URL("/mcp", `${publicOriginEnv}/`));
    }
    const proto = req.headers["x-forwarded-proto"] || "http";
    const hostHeader = req.headers.host || `127.0.0.1:${port}`;
    return getOAuthProtectedResourceMetadataUrl(new URL("/mcp", `${proto}://${hostHeader}/`));
}
function mcpBearerAuth(req, res, next) {
    return requireBearerAuth({
        verifier,
        requiredScopes: [],
        resourceMetadataUrl: getProtectedResourceMetadataUrlForRequest(req),
    })(req, res, next);
}
app.get("/health", (req, res) => {
    const prm = getProtectedResourceMetadataUrlForRequest(req);
    const proto = req.headers["x-forwarded-proto"] || "http";
    const hostHeader = req.headers.host || `127.0.0.1:${port}`;
    res.json({
        ok: true,
        service: "wowsql-mcp",
        apiBase,
        oauthIssuer,
        mcpPublicOrigin: publicOriginEnv || `${proto}://${hostHeader}`,
        protectedResourceMetadata: prm,
    });
});
/**
 * OAuth 2.0 Protected Resource Metadata (RFC 9728).
 * MCP clients discover the authorization server from here.
 * Also serve under `/mcp/.well-known/...` when clients resolve URLs against `.../mcp/`.
 */
function sendProtectedResourceMetadata(req, res) {
    const proto = req.headers["x-forwarded-proto"] || "http";
    const hostHeader = req.headers.host || `127.0.0.1:${port}`;
    /** MCP host only (no path). SDK discovery uses this; must not point at the API or discovery hits prod and 404s. */
    const mcpOrigin = publicOriginEnv || `${proto}://${hostHeader}`;
    const resourceHref = `${mcpOrigin}/mcp`;
    res.type("application/json").json({
        resource: resourceHref,
        authorization_servers: [mcpOrigin],
        scopes_supported: ["mcp:read", "mcp:write", "openid", "profile"],
        bearer_methods_supported: ["header"],
        resource_name: "WoWSQL MCP",
    });
}
app.get("/.well-known/oauth-protected-resource/mcp", sendProtectedResourceMetadata);
app.get("/mcp/.well-known/oauth-protected-resource/mcp", sendProtectedResourceMetadata);
/**
 * Browsers often open GET /mcp — MCP clients use POST (JSON-RPC) with Bearer token.
 * Do not expose server metadata here; return 401 so the URL does not look like a public API catalog.
 */
app.get("/mcp", (_req, res) => {
    res.status(401).type("text/html; charset=utf-8").send("<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"/><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"/><title>Unauthorized</title></head><body><p>You are not authorized.</p></body></html>");
});
const verifier = createWowSqlMcpTokenVerifier(apiBase);
async function mcpPostHandler(req, res) {
    const startedAt = Date.now();
    const fullUrl = new URL(req.originalUrl || req.url || "/mcp", `http://${req.headers.host || "localhost"}`);
    const urlOpts = parseMcpQuery(fullUrl.searchParams);
    const authHeader = req.headers.authorization;
    const scopedRef = urlOpts.projectRef;
    const loggingCtx = {
        apiBase,
        authorization: authHeader,
        projectSlug: scopedRef,
    };
    const server = createWowSqlMcpServer(apiBase, urlOpts, () => authHeader);
    try {
        const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: undefined,
        });
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
        void emitMcpActivity(loggingCtx, scopedRef, {
            event_type: "http",
            operation_name: "mcp_post",
            request_id: req.header("x-request-id") || undefined,
            method: req.method,
            route: "/mcp",
            status_code: res.statusCode,
            success: res.statusCode < 400,
            duration_ms: Date.now() - startedAt,
            project_ref: scopedRef || undefined,
            ip_address: requestIp(req),
            user_agent: req.header("user-agent") || undefined,
            payload: {
                query: {
                    project_ref: urlOpts.projectRef,
                    read_only: urlOpts.readOnly,
                    features: Array.from(urlOpts.features),
                },
                body_size_bytes: Buffer.byteLength(JSON.stringify(req.body ?? {})),
            },
        });
        res.on("close", () => {
            transport.close();
            server.close();
        });
    }
    catch (error) {
        console.error("MCP error:", error);
        void emitMcpActivity(loggingCtx, scopedRef, {
            event_type: "http",
            operation_name: "mcp_post",
            request_id: req.header("x-request-id") || undefined,
            method: req.method,
            route: "/mcp",
            status_code: 500,
            success: false,
            duration_ms: Date.now() - startedAt,
            project_ref: scopedRef || undefined,
            ip_address: requestIp(req),
            user_agent: req.header("user-agent") || undefined,
            error_message: error instanceof Error ? error.message : String(error),
            payload: {
                query: {
                    project_ref: urlOpts.projectRef,
                    read_only: urlOpts.readOnly,
                    features: Array.from(urlOpts.features),
                },
            },
        });
        if (!res.headersSent) {
            res.status(500).json({
                jsonrpc: "2.0",
                error: {
                    code: -32603,
                    message: error instanceof Error ? error.message : "Internal server error",
                },
                id: null,
            });
        }
    }
}
if (allowUnauthenticated) {
    // eslint-disable-next-line no-console
    console.warn("[wowsql-mcp] MCP_ALLOW_UNAUTHENTICATED=true — no Bearer check. Do not use in production.");
    app.post("/mcp", mcpPostHandler);
}
else {
    app.post("/mcp", mcpBearerAuth, mcpPostHandler);
}
app.listen(port, host, () => {
    const hint = publicOriginEnv
        ? `  MCP_PUBLIC_URL: ${publicOriginEnv} (fixed PRM)\n`
        : `  PRM/401 resource_metadata: derived from Host header (use same host as in Cursor, e.g. localhost vs 127.0.0.1)\n`;
    // eslint-disable-next-line no-console
    console.log(`WoWSQL MCP listening on http://${host}:${port}/mcp (API: ${apiBase})\n` +
        `  OAuth issuer: ${oauthIssuer}\n` +
        hint +
        (allowUnauthenticated
            ? "  WARNING: unauthenticated MCP POST enabled\n"
            : ""));
});
