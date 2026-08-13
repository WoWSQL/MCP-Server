import type { Request } from "express";
import type { McpActivityEventPayload, WowSqlClientContext } from "./apiClient.js";
export declare function requestIp(req: Request): string | undefined;
export declare function emitMcpActivity(ctx: WowSqlClientContext, projectSlug: string | null, payload: McpActivityEventPayload): Promise<void>;
export declare function summarizeArgs(args: unknown): Record<string, unknown>;
export declare function summarizeResult(result: unknown): Record<string, unknown>;
