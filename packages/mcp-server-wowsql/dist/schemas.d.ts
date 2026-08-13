/**
 * JSON-schema style tool definitions for AI SDK / typed MCP clients (wowsql-style).
 */
export interface ToolSchemaOptions {
    features?: Array<"account" | "database" | "docs">;
    /** When true, omit account tools and project_id from inputs (project in MCP URL). */
    projectScoped?: boolean;
    readOnly?: boolean;
}
export declare function createToolSchemas(options?: ToolSchemaOptions): Record<string, unknown>;
