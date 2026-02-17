#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { MemosClient } from "./memos-client.js";

// ── Configuration ──

function getConfig(): { baseUrl: string; token: string } {
  const baseUrl = process.env.MEMOS_URL;
  const token = process.env.MEMOS_API_TOKEN;

  if (!baseUrl || !token) {
    console.error(
      "Error: MEMOS_URL and MEMOS_API_TOKEN environment variables are required.",
    );
    console.error("Example:");
    console.error('  MEMOS_URL=https://memos.example.com MEMOS_API_TOKEN=your-token npx mcp-memos');
    process.exit(1);
  }

  return { baseUrl, token };
}

// ── Helpers ──

function formatMemo(memo: {
  name: string;
  content: string;
  visibility: string;
  pinned: boolean;
  tags: string[];
  creator: string;
  createTime: string;
  updateTime: string;
  displayTime: string;
  state: string;
}): string {
  const lines = [
    `**${memo.name}**`,
    `State: ${memo.state} | Visibility: ${memo.visibility}${memo.pinned ? " | Pinned" : ""}`,
    `Creator: ${memo.creator}`,
    `Created: ${memo.createTime} | Updated: ${memo.updateTime}`,
  ];
  if (memo.tags.length > 0) {
    lines.push(`Tags: ${memo.tags.join(", ")}`);
  }
  lines.push("", memo.content);
  return lines.join("\n");
}

// ── Server ──

const config = getConfig();
const client = new MemosClient(config);

const server = new McpServer({
  name: "mcp-memos",
  version: "0.1.0",
});

// ── Tools ──

server.tool(
  "list_memos",
  "List memos with optional filtering, ordering, and pagination. Filter uses CEL expressions.",
  {
    filter: z
      .string()
      .optional()
      .describe(
        "CEL filter expression. Examples: \"creator == 'users/1'\", \"visibility == 'PUBLIC'\", \"content.contains('search term')\", \"visibility in ['PUBLIC', 'PROTECTED']\"",
      ),
    orderBy: z
      .string()
      .optional()
      .describe(
        "Ordering criteria, e.g. 'display_time desc' or 'create_time asc'",
      ),
    pageSize: z
      .number()
      .optional()
      .describe("Maximum number of memos to return (default varies by server)"),
    pageToken: z
      .string()
      .optional()
      .describe("Token for fetching the next page of results"),
  },
  async (params) => {
    const result = await client.listMemos(params);
    const text =
      result.memos.length === 0
        ? "No memos found."
        : result.memos.map(formatMemo).join("\n\n---\n\n") +
          (result.nextPageToken
            ? `\n\n---\nNext page token: ${result.nextPageToken}`
            : "");
    return { content: [{ type: "text", text }] };
  },
);

server.tool(
  "get_memo",
  "Get a specific memo by its name/ID.",
  {
    name: z
      .string()
      .describe(
        "The memo name, e.g. 'memos/abc123' or just 'abc123'",
      ),
  },
  async (params) => {
    const memo = await client.getMemo(params.name);
    return { content: [{ type: "text", text: formatMemo(memo) }] };
  },
);

server.tool(
  "create_memo",
  "Create a new memo with markdown content.",
  {
    content: z.string().describe("The memo content (supports Markdown)"),
    visibility: z
      .enum(["PUBLIC", "PROTECTED", "PRIVATE"])
      .optional()
      .describe("Visibility level: PUBLIC, PROTECTED, or PRIVATE"),
    pinned: z.boolean().optional().describe("Whether to pin the memo"),
  },
  async (params) => {
    const memo = await client.createMemo(params);
    return {
      content: [
        {
          type: "text",
          text: `Memo created successfully.\n\n${formatMemo(memo)}`,
        },
      ],
    };
  },
);

server.tool(
  "update_memo",
  "Update an existing memo. Only provided fields will be changed.",
  {
    name: z
      .string()
      .describe("The memo name, e.g. 'memos/abc123' or just 'abc123'"),
    content: z.string().optional().describe("New content for the memo"),
    visibility: z
      .enum(["PUBLIC", "PROTECTED", "PRIVATE"])
      .optional()
      .describe("New visibility level"),
    pinned: z.boolean().optional().describe("Whether to pin/unpin the memo"),
  },
  async (params) => {
    const { name, ...updates } = params;
    const memo = await client.updateMemo(name, updates);
    return {
      content: [
        {
          type: "text",
          text: `Memo updated successfully.\n\n${formatMemo(memo)}`,
        },
      ],
    };
  },
);

server.tool(
  "delete_memo",
  "Delete a memo by its name/ID.",
  {
    name: z
      .string()
      .describe("The memo name, e.g. 'memos/abc123' or just 'abc123'"),
  },
  async (params) => {
    await client.deleteMemo(params.name);
    return {
      content: [{ type: "text", text: `Memo '${params.name}' deleted.` }],
    };
  },
);

server.tool(
  "list_tags",
  "List all tags used across memos, optionally filtered by creator.",
  {
    filter: z
      .string()
      .optional()
      .describe("CEL filter expression, e.g. \"creator == 'users/1'\""),
  },
  async (params) => {
    const result = await client.listTags(params);
    if (result.tagAmounts && Object.keys(result.tagAmounts).length > 0) {
      const lines = Object.entries(result.tagAmounts).map(
        ([tag, count]) => `- ${tag} (${count})`,
      );
      return {
        content: [{ type: "text", text: `Tags:\n${lines.join("\n")}` }],
      };
    }
    if (result.tags && result.tags.length > 0) {
      const lines = result.tags.map((t) => `- ${t.name}`);
      return {
        content: [{ type: "text", text: `Tags:\n${lines.join("\n")}` }],
      };
    }
    return { content: [{ type: "text", text: "No tags found." }] };
  },
);

server.tool(
  "list_resources",
  "List all uploaded resources/attachments.",
  {},
  async () => {
    const result = await client.listResources();
    if (result.resources.length === 0) {
      return { content: [{ type: "text", text: "No resources found." }] };
    }
    const lines = result.resources.map(
      (r) =>
        `- ${r.name}: ${r.filename} (${r.type}, ${r.size} bytes, created ${r.createTime})`,
    );
    return {
      content: [{ type: "text", text: `Resources:\n${lines.join("\n")}` }],
    };
  },
);

server.tool(
  "list_memo_comments",
  "List all comments on a specific memo.",
  {
    name: z
      .string()
      .describe("The memo name, e.g. 'memos/abc123' or just 'abc123'"),
  },
  async (params) => {
    const result = await client.listMemoComments(params.name);
    if (result.memos.length === 0) {
      return { content: [{ type: "text", text: "No comments found." }] };
    }
    const text = result.memos.map(formatMemo).join("\n\n---\n\n");
    return { content: [{ type: "text", text }] };
  },
);

server.tool(
  "create_memo_comment",
  "Add a comment to a specific memo.",
  {
    name: z
      .string()
      .describe(
        "The parent memo name, e.g. 'memos/abc123' or just 'abc123'",
      ),
    content: z.string().describe("The comment content (supports Markdown)"),
    visibility: z
      .enum(["PUBLIC", "PROTECTED", "PRIVATE"])
      .optional()
      .describe("Visibility level for the comment"),
  },
  async (params) => {
    const { name, ...commentParams } = params;
    const memo = await client.createMemoComment(name, commentParams);
    return {
      content: [
        {
          type: "text",
          text: `Comment added successfully.\n\n${formatMemo(memo)}`,
        },
      ],
    };
  },
);

// ── Start ──

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
