import type { Request } from "express";
import type { McpActivityEventPayload, WowSqlClientContext } from "./apiClient.js";
import { logMcpActivity } from "./apiClient.js";

const SENSITIVE_KEYS = [
  "authorization",
  "token",
  "access_token",
  "refresh_token",
  "password",
  "secret",
  "jwt",
  "apikey",
];

function isSensitiveKey(key: string): boolean {
  const lowered = key.toLowerCase();
  return SENSITIVE_KEYS.some((k) => lowered.includes(k));
}

function sanitizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (isSensitiveKey(k)) {
        out[k] = "[redacted]";
      } else {
        out[k] = sanitizeValue(v);
      }
    }
    return out;
  }
  if (typeof value === "string" && value.length > 1000) {
    return `${value.slice(0, 1000)}…`;
  }
  return value;
}

function toErrorMessage(error: unknown): string | undefined {
  if (!error) return undefined;
  if (error instanceof Error) return error.message;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function requestIp(req: Request): string | undefined {
  const fwd = req.header("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  const real = req.header("x-real-ip");
  if (real) return real;
  return req.ip || undefined;
}

export async function emitMcpActivity(
  ctx: WowSqlClientContext,
  projectSlug: string | null,
  payload: McpActivityEventPayload
): Promise<void> {
  if (!projectSlug) return;
  try {
    const safePayload: McpActivityEventPayload = {
      ...payload,
      payload: payload.payload
        ? (sanitizeValue(payload.payload) as Record<string, unknown>)
        : undefined,
      error_message: toErrorMessage(payload.error_message),
    };
    await logMcpActivity(ctx, projectSlug, safePayload);
  } catch {
    // Activity logging must never break MCP request/tool handling.
  }
}

export function summarizeArgs(args: unknown): Record<string, unknown> {
  if (!args || typeof args !== "object") return {};
  return sanitizeValue(args) as Record<string, unknown>;
}

export function summarizeResult(result: unknown): Record<string, unknown> {
  if (!result || typeof result !== "object") return {};
  const mapped = sanitizeValue(result) as Record<string, unknown>;
  const content = Array.isArray(mapped.content) ? mapped.content.length : undefined;
  return {
    ...mapped,
    content_items: content,
  };
}
