FROM node:20-slim

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/mcp-server-wowsql/package.json packages/mcp-server-wowsql/

RUN npm ci --workspace=@wowsql/mcp-server-wowsql

COPY packages/ packages/

RUN npm run build

ENV PORT=5000
ENV MCP_HOST=0.0.0.0

EXPOSE 5000

CMD ["npm", "start"]
