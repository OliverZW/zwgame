import type { ToolDefinition } from "../../mcp/types";
export const toolDefinitions: ToolDefinition[] = [
  {
    name: "manage_prefab",
    description:
      "Manage Prefab sources/instances. create remaps scene references and returns " +
      "uuidMap. edit restores the previous saved target by default; open intentionally " +
      "switches. Delete checks references. Source edit returns asset-scoped mcp-ref " +
      "handles; use these in later edit operations instead of transient liveUuid " +
      "values. Instantiation/unpack save the active document, not the source.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["create", "open", "edit", "save", "copy", "delete", "instantiate", "unpack"],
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
        node: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        parent: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        tree: {
          type: "object",
          properties: {
            id: {
              type: "string",
              minLength: 1,
              description:
                "Settled revision from a current read. A conflict never executes the requested edit.",
            },
            name: {
              type: "string",
              minLength: 1,
              description:
                "Settled revision from a current read. A conflict never executes the requested edit.",
            },
            parent: {
              type: "string",
              minLength: 1,
              description:
                "Settled revision from a current read. A conflict never executes the requested edit.",
            },
            prefab: {
              type: "string",
              minLength: 1,
              description:
                "Settled revision from a current read. A conflict never executes the requested edit.",
            },
            active: {
              type: "boolean",
            },
            properties: {
              type: "object",
            },
            components: {
              type: "array",
              items: {
                type: "object",
              },
            },
            children: {
              type: "array",
              items: {
                type: "object",
              },
            },
          },
          required: [],
          additionalProperties: false,
        },
        file: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        operations: {
          type: "array",
          items: {
            type: "object",
            properties: {
              tool: {
                type: "string",
                enum: ["edit_nodes", "edit_components", "set_properties"],
              },
              args: {
                type: "object",
              },
              id: {
                type: "string",
                minLength: 1,
                description:
                  "Settled revision from a current read. A conflict never executes the requested edit.",
              },
            },
            required: ["tool", "args"],
            additionalProperties: false,
          },
        },
        force: {
          type: "boolean",
        },
        recursive: {
          type: "boolean",
        },
        dirtyPolicy: {
          type: "string",
          enum: ["error", "save", "discard"],
        },
        expectedRevision: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        restoreTarget: {
          type: "boolean",
          default: true,
          description:
            "For edit, restore the original saved editing target on success or failure. open " +
            "intentionally switches targets.",
        },
      },
      required: ["action"],
      additionalProperties: false,
      allOf: [
        {
          if: {
            properties: {
              action: {
                enum: ["create", "copy"],
              },
            },
            required: ["action"],
          },
          then: {
            required: ["url"],
          },
        },
        {
          if: {
            properties: {
              action: {
                enum: ["open", "edit", "copy", "delete", "instantiate"],
              },
            },
            required: ["action"],
          },
          then: {
            required: ["asset"],
          },
        },
        {
          if: {
            properties: {
              action: {
                enum: ["unpack"],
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
                enum: ["edit"],
              },
            },
            required: ["action"],
          },
          then: {
            required: ["operations"],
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
    name: "edit_prefab_overrides",
    description:
      "Query/apply/revert instance overrides. modified counts changed targets from " +
      "before/after content, not the native boolean. Root placement is preserved by " +
      "Creator. Removed-component actions require fileId.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["query", "apply", "revert", "apply_removed_component", "revert_removed_component"],
        },
        node: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        fileId: {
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
        expectedRevision: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
      },
      required: ["action", "node"],
      additionalProperties: false,
      allOf: [
        {
          if: {
            properties: {
              action: {
                enum: ["apply_removed_component", "revert_removed_component"],
              },
            },
            required: ["action"],
          },
          then: {
            required: ["fileId"],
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
