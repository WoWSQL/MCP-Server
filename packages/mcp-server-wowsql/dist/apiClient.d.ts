export interface WowSqlClientContext {
    apiBase: string;
    authorization: string | undefined;
    /** Resolved project slug (from URL or JWT; caller resolves). */
    projectSlug: string | null;
}
export interface McpActivityEventPayload {
    event_type: "http" | "tool" | "oauth" | string;
    request_id?: string;
    method?: string;
    route?: string;
    tool_name?: string;
    operation_name?: string;
    status_code?: number;
    success?: boolean;
    duration_ms?: number;
    error_message?: string;
    project_ref?: string;
    client_id?: string;
    ip_address?: string;
    user_agent?: string;
    payload?: Record<string, unknown>;
}
export declare function wowsqlFetch(ctx: WowSqlClientContext, path: string, init?: RequestInit): Promise<Response>;
export declare function listProjects(ctx: WowSqlClientContext): Promise<unknown>;
export declare function getProject(ctx: WowSqlClientContext, slug: string): Promise<unknown>;
export declare function listTables(ctx: WowSqlClientContext): Promise<unknown>;
export declare function executeSql(ctx: WowSqlClientContext, query: string): Promise<unknown>;
export declare function searchDocs(ctx: WowSqlClientContext, q: string): Promise<unknown>;
export declare function getDocPage(ctx: WowSqlClientContext, sectionSlug: string, pageSlug: string): Promise<unknown>;
export declare function logMcpActivity(ctx: WowSqlClientContext, projectSlug: string, payload: McpActivityEventPayload): Promise<void>;
/** Block obvious mutating SQL when read-only mode is on */
export declare function assertReadOnlySql(query: string): void;
