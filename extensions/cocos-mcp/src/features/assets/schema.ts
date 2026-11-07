import type { ToolDefinition } from "../../mcp/types";
export const toolDefinitions: ToolDefinition[] = [
  {
    name: "query_assets",
    description:
      "Find assets/subassets by glob/type or UUID/db URL. mode selects " +
      "info/meta/users/dependencies; results are paginated.",
    inputSchema: {
      type: "object",
      properties: {
        asset: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        pattern: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        type: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        mode: {
          type: "string",
          enum: ["search", "info", "meta", "users", "dependencies"],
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
  {
    name: "edit_asset_properties",
    description:
      "Read/write importer or strictly typed material properties. refresh accepts " +
      "existing UUID or db://assets URL; new external files require a URL. kind is " +
      "required for get/set. Prefab syncNodeName is derived/read-only. Writable " +
      "importer values are verified after reimport; mismatch returns " +
      "IMPORTER_VALUE_REJECTED and attempts rollback.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["get", "set", "refresh"],
        },
        asset: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        kind: {
          type: "string",
          enum: ["importer", "material"],
        },
        paths: {
          type: "array",
          items: {
            type: "string",
            minLength: 1,
            description:
              "Settled revision from a current read. A conflict never executes the requested edit.",
          },
        },
        includeSchema: {
          type: "boolean",
        },
        edits: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: {
                type: "string",
                minLength: 1,
                description:
                  "Settled revision from a current read. A conflict never executes the requested edit.",
              },
              value: {},
            },
            required: ["path", "value"],
            additionalProperties: false,
          },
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
        expectedRevision: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
      },
      required: ["action", "asset"],
      additionalProperties: false,
      allOf: [
        {
          if: {
            properties: {
              action: {
                enum: ["get", "set"],
              },
            },
            required: ["action"],
          },
          then: {
            required: ["kind"],
          },
        },
        {
          if: {
            properties: {
              action: {
                enum: ["set"],
              },
            },
            required: ["action"],
          },
          then: {
            required: ["edits"],
          },
        },
      ],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "manage_assets",
    description:
      "Create/read/write/copy/delete project assets. Text/JSON/scripts are UTF-8; " +
      "material creation uses Creator serialization. No arbitrary JS execution. Deletes " +
      "reject active/referenced assets unless force is explicit.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["create", "read", "write", "copy", "delete"],
        },
        asset: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        url: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        kind: {
          type: "string",
          enum: ["text", "json", "script", "material"],
        },
        content: {
          type: "string",
          maxLength: 16777216,
        },
        effect: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        technique: {
          type: "integer",
          minimum: 0,
        },
        force: {
          type: "boolean",
        },
        expectedRevision: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        maxBytes: {
          type: "integer",
          minimum: 1024,
          maximum: 65536,
          description:
            "UTF-8 response budget, 1024..65536 bytes; default 8192. Follow pagination/result handles.",
        },
      },
      required: ["action"],
      additionalProperties: false,
      allOf: [
        {
          if: {
            properties: {
              action: {
                const: "create",
              },
            },
          },
          then: {
            required: ["url", "kind"],
          },
        },
        {
          if: {
            properties: {
              action: {
                enum: ["read", "write", "copy", "delete"],
              },
            },
          },
          then: {
            required: ["asset"],
          },
        },
        {
          if: {
            properties: {
              action: {
                const: "copy",
              },
            },
          },
          then: {
            required: ["url"],
          },
        },
        {
          if: {
            properties: {
              action: {
                const: "write",
              },
            },
          },
          then: {
            required: ["content"],
          },
        },
      ],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    },
  },
];
