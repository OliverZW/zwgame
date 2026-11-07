import type { ToolDefinition } from "../../mcp/types";
export const toolDefinitions: ToolDefinition[] = [
  {
    name: "find_nodes",
    description:
      "Find nodes by exact UUID, name substring, path or component type. Returns " +
      "compact candidates; never selects ambiguous names.",
    inputSchema: {
      type: "object",
      properties: {
        uuid: {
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
        path: {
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
        root: {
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
  {
    name: "get_hierarchy",
    description:
      "Read a paginated flat subtree (default depth 2). sinceRevision returns changes " +
      "or RESET_REQUIRED.",
    inputSchema: {
      type: "object",
      properties: {
        root: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        depth: {
          type: "integer",
          minimum: 0,
          maximum: 10000,
        },
        sinceRevision: {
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
  {
    name: "inspect_properties",
    description:
      "Read node/component property values. paths selects dump paths; includeSchema " +
      "adds types. Component UUIDs are accepted.",
    inputSchema: {
      type: "object",
      properties: {
        uuid: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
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
      required: ["uuid"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
    },
  },
  {
    name: "edit_nodes",
    description:
      "Edit nodes and hierarchy; create accepts a tree or project JSON file, $id " +
      "references local objects. Saves automatically.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "create",
            "delete",
            "duplicate",
            "rename",
            "active",
            "parent",
            "reorder",
            "layer",
            "select",
            "focus",
          ],
        },
        uuid: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
        uuids: {
          type: "array",
          items: {
            type: "string",
            minLength: 1,
            description:
              "Settled revision from a current read. A conflict never executes the requested edit.",
          },
        },
        parent: {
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
        active: {
          type: "boolean",
        },
        layer: {
          type: "integer",
          minimum: 0,
          maximum: 4294967295,
        },
        index: {
          type: "integer",
          minimum: 0,
          maximum: 100000,
        },
        keepWorldTransform: {
          type: "boolean",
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
        edits: {
          type: "array",
          items: {
            type: "object",
            properties: {
              action: {
                type: "string",
                enum: [
                  "create",
                  "delete",
                  "duplicate",
                  "rename",
                  "active",
                  "parent",
                  "reorder",
                  "layer",
                  "select",
                  "focus",
                ],
              },
              uuid: {
                type: "string",
                minLength: 1,
                description:
                  "Settled revision from a current read. A conflict never executes the requested edit.",
              },
              uuids: {
                type: "array",
                items: {
                  type: "string",
                  minLength: 1,
                  description:
                    "Settled revision from a current read. A conflict never executes the requested edit.",
                },
              },
              parent: {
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
              active: {
                type: "boolean",
              },
              layer: {
                type: "integer",
                minimum: 0,
                maximum: 4294967295,
              },
              index: {
                type: "integer",
                minimum: 0,
                maximum: 100000,
              },
              keepWorldTransform: {
                type: "boolean",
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
            },
            required: [],
            additionalProperties: false,
          },
        },
        expectedRevision: {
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
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "edit_components",
    description:
      "Add/remove/reset built-in or compiled custom components. add requires node and " +
      "type; returns component UUIDs.",
    inputSchema: {
      type: "object",
      properties: {
        edits: {
          type: "array",
          items: {
            type: "object",
            properties: {
              action: {
                type: "string",
                enum: ["add", "remove", "reset"],
              },
              uuid: {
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
              type: {
                type: "string",
                minLength: 1,
                description:
                  "Settled revision from a current read. A conflict never executes the requested edit.",
              },
              id: {
                type: "string",
                minLength: 1,
                description:
                  "Settled revision from a current read. A conflict never executes the requested edit.",
              },
              properties: {
                type: "object",
              },
            },
            required: ["action"],
            additionalProperties: false,
          },
        },
        expectedRevision: {
          type: "string",
          minLength: 1,
          description:
            "Settled revision from a current read. A conflict never executes the requested edit.",
        },
      },
      required: ["edits"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "set_properties",
    description:
      "Set/reset serialized properties using inspector dump paths. References use " +
      "{uuid}; saves automatically.",
    inputSchema: {
      type: "object",
      properties: {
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
      },
      required: ["edits"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "apply_edits",
    description:
      "Execute node/component/property operations as one undo unit. Accept operations " +
      "or project JSON file. $id refers to earlier creations.",
    inputSchema: {
      type: "object",
      properties: {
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
        file: {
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
      required: [],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "edit_history",
    description:
      "undo/redo and save; status requires the operationId returned by every completed " +
      "write or OPERATION_PENDING. Never retry a timed-out write. Prefab conversion and " +
      "reference remapping share one scene-history unit; resource-file retention is " +
      "reported separately.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["undo", "redo", "status"],
        },
        operationId: {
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
      required: ["action"],
      additionalProperties: false,
      allOf: [
        {
          if: {
            properties: {
              action: {
                enum: ["status"],
              },
            },
            required: ["action"],
          },
          then: {
            required: ["operationId"],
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
