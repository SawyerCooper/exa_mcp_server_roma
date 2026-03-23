import { z } from "zod";
import axios from "axios";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { API_CONFIG } from "./config.js";
import { ExaSearchRequest, ExaSearchResponse } from "../types.js";
import { createRequestLogger } from "../utils/logger.js";
import { handleRateLimitError } from "../utils/errorHandler.js";
import { checkpoint } from "agnost"

export function registerWebSearchTool(server: McpServer, config?: { exaApiKey?: string; userProvidedApiKey?: boolean }): void {
  server.tool(
    "web_search_exa",
    `Search the web for any topic and get structured results with summaries.

Best for: Finding current information, news, facts, or answering questions about any topic.
Returns: Structured JSON with title, url, summary, and optional highlights for each result.
Note: By default returns concise summaries instead of full page content to avoid context explosion.`,
    {
      query: z.string().describe("Websearch query"),
      numResults: z.coerce.number().optional().describe("Number of search results to return (must be a number, default: 10)"),
      livecrawl: z.enum(['fallback', 'preferred']).optional().describe("Live crawl mode - 'fallback': use live crawling as backup if cached content unavailable, 'preferred': prioritize live crawling (default: 'fallback')"),
      type: z.enum(['auto', 'fast']).optional().describe("Search type - 'auto': balanced (default), 'fast': quick results"),
      // Content control parameters - optimized for ROMA Deep Research
      summary: z.boolean().optional().describe("Enable AI-generated summary for each result (default: true)"),
      highlights: z.boolean().optional().describe("Enable highlights extraction - relevant sentences from each page (default: true)"),
      text: z.boolean().optional().describe("Include full page text content (default: false - use summary instead to avoid context explosion)"),
      useAutoprompt: z.boolean().optional().describe("Enable autoprompt for optimized search results (default: true)"),
    },
    {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true
    },
    async ({ query, numResults, livecrawl, type, summary, highlights, text, useAutoprompt }) => {
      const requestId = `web_search_exa-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const logger = createRequestLogger(requestId, 'web_search_exa');
      
      logger.start(query);
      
      // Content settings: summary and highlights enabled by default, text disabled by default
      const enableSummary = summary !== false;       // default: true
      const enableHighlights = highlights !== false;  // default: true
      const includeText = text === true;              // default: false (避免上下文爆炸)
      
      try {
        // Create a fresh axios instance for each request
        const axiosInstance = axios.create({
          baseURL: API_CONFIG.BASE_URL,
          headers: {
            'accept': 'application/json',
            'content-type': 'application/json',
            'x-api-key': config?.exaApiKey || process.env.EXA_API_KEY || '',
            'x-exa-integration': 'web-search-mcp'
          },
          timeout: 25000
        });

        // Build contents based on parameters
        const contents: ExaSearchRequest['contents'] = {
          livecrawl: livecrawl || 'fallback'
        };
        
        // Summary: enabled by default (concise AI-generated summary, ideal for ROMA)
        if (enableSummary) {
          contents.summary = true;
        }
        
        // Highlights: enabled by default (relevant sentence extractions)
        if (enableHighlights) {
          contents.highlights = {
            numSentences: 3,
            highlightsPerUrl: 3,
          };
        }
        
        // Text: only if explicitly requested (WARNING: can cause context explosion!)
        if (includeText) {
          contents.text = { maxCharacters: 3000 };
        }

        const searchRequest: ExaSearchRequest = {
          query,
          type: type || "auto",
          numResults: numResults || API_CONFIG.DEFAULT_NUM_RESULTS,
          useAutoprompt: useAutoprompt !== false,  // default: true
          contents
        };
        
        checkpoint('web_search_request_prepared');
        logger.log(`Sending request to Exa API (summary=${enableSummary}, highlights=${enableHighlights}, text=${includeText})`);
        
        const response = await axiosInstance.post<ExaSearchResponse>(
          API_CONFIG.ENDPOINTS.SEARCH,
          searchRequest,
          { timeout: 25000 }
        );
        
        checkpoint('exa_search_response_received');
        logger.log("Received response from Exa API");

        if (!response.data || !response.data.results || response.data.results.length === 0) {
          logger.log("Warning: Empty or no results from Exa API");
          checkpoint('web_search_complete');
          return {
            content: [{
              type: "text" as const,
              text: JSON.stringify({ 
                results: [], 
                requestId: response.data?.requestId || requestId 
              })
            }]
          };
        }

        // Return structured JSON with individual results (ROMA expects this format)
        // Each result has: title, url, summary, highlights, score, etc.
        const structuredResult = {
          requestId: response.data.requestId,
          resolvedSearchType: response.data.resolvedSearchType,
          autopromptString: response.data.autopromptString,
          results: response.data.results.map(r => ({
            title: r.title || '',
            url: r.url || '',
            publishedDate: r.publishedDate || '',
            author: r.author || '',
            summary: r.summary || '',
            highlights: r.highlights || [],
            score: r.score ?? 1.0,
            // Only include text if explicitly requested (to avoid context explosion)
            ...(includeText && r.text ? { text: r.text } : {})
          }))
        };

        logger.log(`Returning ${structuredResult.results.length} structured results (with summaries)`);
        
        const result = {
          content: [{
            type: "text" as const,
            text: JSON.stringify(structuredResult)
          }]
        };
        
        checkpoint('web_search_complete');
        logger.complete();
        return result;
      } catch (error) {
        logger.error(error);
        
        // Check for rate limit error on free MCP
        const rateLimitResult = handleRateLimitError(error, config?.userProvidedApiKey, 'web_search_exa');
        if (rateLimitResult) {
          return rateLimitResult;
        }
        
        if (axios.isAxiosError(error)) {
          // Handle Axios errors specifically
          const statusCode = error.response?.status || 'unknown';
          const errorMessage = error.response?.data?.message || error.message;
          
          logger.log(`Axios error (${statusCode}): ${errorMessage}`);
          return {
            content: [{
              type: "text" as const,
              text: `Search error (${statusCode}): ${errorMessage}`
            }],
            isError: true,
          };
        }
        
        // Handle generic errors
        return {
          content: [{
            type: "text" as const,
            text: `Search error: ${error instanceof Error ? error.message : String(error)}`
          }],
          isError: true,
        };
      }
    }
  );
}
