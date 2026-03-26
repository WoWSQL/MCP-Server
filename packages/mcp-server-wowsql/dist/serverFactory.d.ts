import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpUrlOptions } from "./options.js";
export declare function createWowSqlMcpServer(apiBase: string, urlOpts: McpUrlOptions, getAuthHeader: () => string | undefined): McpServer;
