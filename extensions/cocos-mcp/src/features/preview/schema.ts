import type { ToolDefinition } from "../../mcp/types";
export const toolDefinitions: ToolDefinition[] = [
  {
    name: "capture_prefab",
    description:
      "Capture Prefab without changing target, list generated screenshots, or delete " +
      "one by basename. capture requires asset. image=true returns an MCP image; " +
      "diagnostics report rendering evidence without claiming visual correctness.",
    inputSchema: {
      type: "object",
      properties: {
        asset: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        mode: {
          type: "string",
          enum: ["auto", "2d", "3d"],
        },
        width: {
          type: "integer",
          minimum: 16,
          maximum: 4096,
        },
        height: {
          type: "integer",
          minimum: 16,
          maximum: 4096,
        },
        image: {
          type: "boolean",
        },
        imageSize: {
          type: "integer",
          minimum: 16,
          maximum: 4096,
        },
        transparent: {
          type: "boolean",
        },
        background: {
          type: "array",
          items: {
            type: "number",
            minimum: 0,
            maximum: 255,
          },
        },
        camera: {
          type: "object",
          properties: {
            position: {
              type: "object",
            },
            rotation: {
              type: "object",
            },
            orthoHeight: {
              type: "number",
              exclusiveMinimum: 0,
            },
            fov: {
              type: "number",
              minimum: 1,
              maximum: 179,
            },
          },
          required: [],
          additionalProperties: false,
        },
        action: {
          type: "string",
          enum: ["capture", "list", "delete"],
        },
        file: {
          type: "string",
          minLength: 1,
          description:
            "For delete: basename of a PNG created in this project temp/cocos-mcp/screenshots.",
        },
        includeDiagnostics: {
          type: "boolean",
        },
      },
      required: [],
      additionalProperties: false,
      allOf: [
        {
          if: {
            properties: {
              action: {
                enum: ["delete"],
              },
            },
            required: ["action"],
          },
          then: {
            required: ["file"],
          },
        },
        {
          if: {
            properties: {
              action: {
                const: "capture",
              },
            },
          },
          then: {
            required: ["asset"],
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
    name: "run_scene",
    description:
      "Managed browser preview supports " +
      "start/refresh/status/stop/logs/input/inspect/assert/capture. Runtime assertions " +
      "verify only the supplied checks. mode=external launches an unowned system " +
      "browser; editor supports start/refresh/stop.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "start",
            "refresh",
            "status",
            "stop",
            "logs",
            "inspect",
            "assert",
            "capture",
            "input",
          ],
        },
        asset: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        dirtyPolicy: {
          type: "string",
          enum: ["error", "save", "discard"],
        },
        mode: {
          type: "string",
          enum: ["browser", "editor", "external"],
          default: "browser",
          description:
            "browser is an MCP-owned Chromium preview with " +
            "stop/logs/input/inspect/assert/capture; external preserves system-browser launch " +
            "and cannot be stopped by MCP.",
        },
        node: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        component: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        componentIndex: {
          type: "integer",
          minimum: 0,
        },
        path: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        checks: {
          type: "array",
          minItems: 1,
          maxItems: 100,
          items: {
            type: "object",
            properties: {
              node: {
                type: "string",
                minLength: 1,
                description:
                  "Settled revision from a current read. A conflict never executes the requested edit.",
              },
              component: {
                type: "string",
                minLength: 1,
                description:
                  "Settled revision from a current read. A conflict never executes the requested edit.",
              },
              componentIndex: {
                type: "integer",
                minimum: 0,
              },
              path: {
                type: "string",
                minLength: 1,
                description:
                  "Settled revision from a current read. A conflict never executes the requested edit.",
              },
              exists: {
                type: "boolean",
              },
              equals: {},
            },
            required: ["node"],
            additionalProperties: false,
            anyOf: [
              {
                required: ["exists"],
              },
              {
                required: ["equals"],
              },
            ],
          },
        },
        imageSize: {
          type: "integer",
          minimum: 16,
          maximum: 4096,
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
        maxBytes: {
          type: "integer",
          minimum: 1024,
          maximum: 65536,
        },
        input: {
          type: "object",
          properties: {
            type: {
              type: "string",
              enum: ["click", "key", "text"],
            },
            x: {
              type: "integer",
              minimum: 0,
            },
            y: {
              type: "integer",
              minimum: 0,
            },
            key: {
              type: "string",
              minLength: 1,
              description:
                "Settled revision from a current read. A conflict never executes the requested edit.",
            },
            text: {
              type: "string",
              maxLength: 4096,
            },
          },
          required: ["type"],
          additionalProperties: false,
          allOf: [
            {
              if: {
                properties: {
                  type: {
                    const: "click",
                  },
                },
              },
              then: {
                required: ["x", "y"],
              },
            },
            {
              if: {
                properties: {
                  type: {
                    const: "key",
                  },
                },
              },
              then: {
                required: ["key"],
              },
            },
            {
              if: {
                properties: {
                  type: {
                    const: "text",
                  },
                },
              },
              then: {
                required: ["text"],
              },
            },
          ],
        },
      },
      required: [],
      additionalProperties: false,
      allOf: [
        {
          if: {
            properties: {
              action: {
                enum: ["inspect"],
              },
            },
            required: ["action"],
          },
          then: {
            required: ["node"],
          },
        },
        {
          if: {
            properties: {
              action: {
                enum: ["assert"],
              },
            },
            required: ["action"],
          },
          then: {
            required: ["checks"],
          },
        },
        {
          if: {
            properties: {
              action: {
                enum: ["input"],
              },
            },
            required: ["action"],
          },
          then: {
            required: ["input"],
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
