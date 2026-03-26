import { InvalidTokenError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import type { OAuthTokenVerifier } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";

function decodeJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new InvalidTokenError("Invalid JWT format");
  }
  const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const json = Buffer.from(b64 + pad, "base64").toString("utf8");
  return JSON.parse(json) as Record<string, unknown>;
}

/**
 * Validates Bearer tokens against the WoWSQL API (`GET /api/v1/auth/me`).
 * `exp` / `scope` come from the JWT payload after the API proves the signature.
 */
function upstreamOriginForNodeFetch(url: string): string {
  const s = url.replace(/\/$/, "");
  try {
    const u = new URL(s);
    if (u.hostname === "localhost") {
      u.hostname = "127.0.0.1";
    }
    return u.toString().replace(/\/$/, "");
  } catch {
    return s;
  }
}

export function createWowSqlMcpTokenVerifier(apiBase: string): OAuthTokenVerifier {
  const base = upstreamOriginForNodeFetch(apiBase.replace(/\/$/, ""));

  return {
    async verifyAccessToken(token: string): Promise<AuthInfo> {
      const me = await fetch(`${base}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(60_000),
      });

      if (!me.ok) {
        throw new InvalidTokenError(
          me.status === 401 ? "Invalid or expired token" : "Token validation failed"
        );
      }

      let payload: Record<string, unknown>;
      try {
        payload = decodeJwtPayload(token);
      } catch (e) {
        if (e instanceof InvalidTokenError) throw e;
        throw new InvalidTokenError("Invalid token format");
      }

      const exp = payload.exp;
      if (typeof exp !== "number" || Number.isNaN(exp)) {
        throw new InvalidTokenError("Token has no expiration time");
      }

      const scopeStr = typeof payload.scope === "string" ? payload.scope : "";
      const scopes = scopeStr.split(/\s+/).filter(Boolean);
      const finalScopes =
        scopes.length > 0 ? scopes : ["mcp:read", "mcp:write"];

      return {
        token,
        clientId: String(
          payload.oauth_client_id ?? payload.client_id ?? "wowsql-mcp"
        ),
        scopes: finalScopes,
        expiresAt: exp,
      };
    },
  };
}
