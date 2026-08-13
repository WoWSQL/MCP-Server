/** Parsed from MCP server URL query string (wowsql-style). */
export type FeatureGroup = "account" | "database" | "docs";
export interface McpUrlOptions {
    projectRef: string | null;
    readOnly: boolean;
    features: Set<FeatureGroup>;
}
export declare function parseMcpQuery(searchParams: URLSearchParams): McpUrlOptions;
export declare function projectScopedFeatures(opts: McpUrlOptions): Set<FeatureGroup>;
