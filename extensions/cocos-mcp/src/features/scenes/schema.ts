import type { ToolDefinition } from "../../mcp/types";
export const toolDefinitions: ToolDefinition[] = [
  {
    name: "manage_scene",
    description:
      "Manage scene assets only, including protected deletion. save/configure/close " +
      "reject Prefab mode. save_as keeps the active target; results identify saved " +
      "asset and target changes. save_as rebinds root Scene/PrefabInfo identity to the " +
      "new asset and preserves intentional external asset references.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["create", "open", "save", "save_as", "close", "configure", "delete"],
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
        mode: {
          type: "string",
          enum: ["2d", "3d"],
        },
        dirtyPolicy: {
          type: "string",
          enum: ["error", "save", "discard"],
        },
        edits: {
          type: "array",
          items: {
            type: "object",
            properties: {
              uuid: {
                type: "string",
                minLength: 1,
                description:
                  "Settled revision from a current read. A conflict never executes the requested edit.",
              },
              path: {
                type: "string",
                minLength: 1,
                description:
                  "Settled revision from a current read. A conflict never executes the requested edit.",
              },
              value: {},
              reset: {
                type: "boolean",
              },
              node: {
                type: "string",
                minLength: 1,
                description:
                  "Settled revision from a current read. A conflict never executes the requested edit.",
              },
            },
            required: ["uuid", "path"],
            additionalProperties: false,
          },
        },
        expectedRevision: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        force: {
          type: "boolean",
          description:
            "Explicitly allow deleting a referenced scene; active editing targets cannot be deleted.",
        },
      },
      required: ["action"],
      additionalProperties: false,
      allOf: [
        {
          if: {
            properties: {
              action: {
                enum: ["create", "save_as"],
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
                enum: ["open", "delete"],
              },
            },
            required: ["action"],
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
];
