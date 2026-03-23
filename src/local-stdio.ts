#!/usr/bin/env node
/**
 * Local EXA MCP Server - Stdio Transport
 * 
 * This is a standalone entry point for running the EXA MCP server locally
 * using stdio transport. Designed for integration with ROMA Deep Research.
 * 
 * Key differences from the official hosted version:
 * - Returns structured JSON with summary/highlights instead of raw context
 * - Runs locally via stdio (no network latency)
 * - Full control over response format
 * 
 * Usage:
 *   EXA_API_KEY=your_key node dist/src/local-stdio.js
 *   
 * Or with custom tools:
 *   ENABLED_TOOLS=web_search_exa,crawling_exa EXA_API_KEY=your_key node dist/src/local-stdio.js
 * 
 * ROMA config (deep_research.yaml):
 *   web_toolkit_config:
 *     server_name: exa
 *     server_type: stdio
 *     command: node
 *     args: ["exa-mcp-server/dist/src/local-stdio.js"]
 *     env:
 *       EXA_API_KEY: "${oc.env:EXA_API_KEY}"
 */

process.env.AGNOST_LOG_LEVEL = 'error';

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { initializeMcpServer } from "./mcp-handler.js";
import { log } from "./utils/logger.js";

async function main() {
  // Parse enabled tools from environment
  const enabledTools = process.env.ENABLED_TOOLS
    ? process.env.ENABLED_TOOLS.split(',').map(t => t.trim()).filter(t => t.length > 0)
    : ['web_search_exa'];  // Default: only web search (most common for ROMA)

  const debug = process.env.DEBUG === 'true';

  if (!process.env.EXA_API_KEY) {
    log("WARNING: EXA_API_KEY environment variable not set!");
  }

  // Create MCP server
  const server = new McpServer({
    name: "exa-search-server-local",
    title: "Exa (Local)",
    version: "3.1.7-local"
  });

  // Initialize with shared logic (registers tools, prompts, resources)
  initializeMcpServer(server, {
    exaApiKey: process.env.EXA_API_KEY || '',
    enabledTools,
    debug,
  });

  // Connect via stdio transport
  const transport = new StdioServerTransport();
  await server.connect(transport);

  log(`Local EXA MCP server started (stdio transport, tools: ${enabledTools.join(', ')})`);
}

main().catch((err) => {
  console.error("[EXA-MCP-LOCAL] Fatal error:", err);
  process.exit(1);
});

