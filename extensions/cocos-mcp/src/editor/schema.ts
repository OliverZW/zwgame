import type { ToolDefinition } from "../mcp/types";
export const toolDefinitions: ToolDefinition[] = [
  {
    name: "editor_status",
    description:
      "Read project identity, content revision, running/installed version and schema " +
      "hash. ui reads actual selection/camera; diagnostics reads MCP events; contract " +
      "reads the current tool catalog. Managed runtime logs use run_scene.logs.",
    inputSchema: {
      type: "object",
      properties: {
        topic: {
          type: "string",
          enum: ["status", "components", "ui", "diagnostics", "contract"],
        },
        search: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        cursor: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 500,
        },
        fields: {
          type: "array",
          items: {
            type: "string",
            minLength: 1,
            description:
              "Settled revision from a current read. A conflict never executes the requested edit.",
          },
        },
        maxBytes: {
          type: "integer",
          minimum: 1024,
          maximum: 65536,
          description:
            "UTF-8 response budget, 1024..65536 bytes; default 8192. Follow pagination/result handles.",
        },
        resultHandle: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
      },
      required: [],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
    },
  },
];
