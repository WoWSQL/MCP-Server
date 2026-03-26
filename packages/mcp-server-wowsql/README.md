# @wowsql/mcp-server-wowsql

HTTP MCP server for WoWSQL: **projects**, **SQL**, **docs search**, optional **storage** — with URL flags like Supabase (`project_ref`, `read_only`, `features`).

## Install

```bash
npm install @wowsql/mcp-server-wowsql
```

## CLI

```bash
export WOWSQL_API_BASE=https://api.wowsql.com
npx wowsql-mcp
# listens on 0.0.0.0:8787 — override with PORT / MCP_HOST
```

## Programmatic

```ts
import { createToolSchemas, parseMcpQuery } from '@wowsql/mcp-server-wowsql';

const schemas = createToolSchemas({
  features: ['database', 'docs'],
  projectScoped: true,
  readOnly: true,
});
```

## Auth

Clients must send `Authorization: Bearer <oauth_access_token>` on each MCP HTTP request. Obtain tokens via WoWSQL OAuth (`/.well-known/oauth-authorization-server` on the API host).

## License

Apache-2.0
