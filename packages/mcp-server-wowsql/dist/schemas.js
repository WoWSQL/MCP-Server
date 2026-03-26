/**
 * JSON-schema style tool definitions for AI SDK / typed MCP clients (Supabase-style).
 */
const allTools = {
    list_projects: {
        description: "List all WoWSQL projects for the authenticated user.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    get_project: {
        description: "Get details for a WoWSQL project by slug.",
        inputSchema: {
            type: "object",
            properties: { slug: { type: "string", description: "Project slug" } },
            required: ["slug"],
            additionalProperties: false,
        },
    },
    list_tables: {
        description: "List tables in the project database.",
        inputSchema: {
            type: "object",
            properties: {
                project_slug: {
                    type: "string",
                    description: "Project slug when MCP URL is not project-scoped",
                },
            },
            additionalProperties: false,
        },
    },
    execute_sql: {
        description: "Execute SQL against the project database.",
        inputSchema: {
            type: "object",
            properties: {
                query: { type: "string", description: "SQL statement" },
                project_slug: {
                    type: "string",
                    description: "Project slug when MCP URL is not project-scoped",
                },
            },
            required: ["query"],
            additionalProperties: false,
        },
    },
    search_docs: {
        description: "Search WoWSQL documentation.",
        inputSchema: {
            type: "object",
            properties: { q: { type: "string", description: "Search query (min 2 chars)" } },
            required: ["q"],
            additionalProperties: false,
        },
    },
    list_storage_buckets: {
        description: "List storage buckets for a project.",
        inputSchema: {
            type: "object",
            properties: {
                project_slug: {
                    type: "string",
                    description: "Project slug when MCP URL is not project-scoped",
                },
            },
            additionalProperties: false,
        },
    },
};
export function createToolSchemas(options = {}) {
    const { features = ["account", "database", "docs"], projectScoped = false, readOnly = false, } = options;
    const out = {};
    const want = new Set(features);
    if (!projectScoped && want.has("account")) {
        out.list_projects = allTools.list_projects;
        out.get_project = allTools.get_project;
    }
    if (want.has("database")) {
        out.list_tables = allTools.list_tables;
        out.execute_sql = {
            ...allTools.execute_sql,
            description: readOnly
                ? `[read-only] ${executeSqlReadOnlyNote()}`
                : allTools.execute_sql.description,
        };
    }
    if (want.has("docs")) {
        out.search_docs = allTools.search_docs;
    }
    if (want.has("storage")) {
        out.list_storage_buckets = allTools.list_storage_buckets;
    }
    return out;
}
function executeSqlReadOnlyNote() {
    return "Mutating SQL is disabled in read_only mode.";
}
