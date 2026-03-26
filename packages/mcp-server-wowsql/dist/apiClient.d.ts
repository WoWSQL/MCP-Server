export interface WowSqlClientContext {
    apiBase: string;
    authorization: string | undefined;
    /** Resolved project slug (from URL or JWT; caller resolves). */
    projectSlug: string | null;
}
export declare function wowsqlFetch(ctx: WowSqlClientContext, path: string, init?: RequestInit): Promise<Response>;
export declare function listProjects(ctx: WowSqlClientContext): Promise<unknown>;
export declare function getProject(ctx: WowSqlClientContext, slug: string): Promise<unknown>;
export declare function listTables(ctx: WowSqlClientContext): Promise<unknown>;
export declare function executeSql(ctx: WowSqlClientContext, query: string): Promise<unknown>;
export declare function searchDocs(ctx: WowSqlClientContext, q: string): Promise<unknown>;
export declare function listBuckets(ctx: WowSqlClientContext, slug: string): Promise<unknown>;
/** Block obvious mutating SQL when read-only mode is on */
export declare function assertReadOnlySql(query: string): void;
