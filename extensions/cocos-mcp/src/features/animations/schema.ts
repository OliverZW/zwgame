import type { ToolDefinition } from "../../mcp/types";
export const toolDefinitions: ToolDefinition[] = [
  {
    name: "manage_animation",
    description:
      "Create/read/edit/copy/delete writable standalone .anim clips and bind/unbind " +
      "cc.Animation. Time is seconds. edit requires expectedClipRevision from get; " +
      "changes execute in order and commit together. Asset compensation is separate " +
      "from scene undo. Imported skeletal clips, animation graphs and legacy conversion " +
      "are unsupported.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        action: {
          enum: ["create", "get", "edit", "copy", "delete", "bind", "unbind"],
        },
        asset: {
          type: "string",
          minLength: 1,
        },
        url: {
          type: "string",
          minLength: 1,
        },
        clip: {
          type: "object",
          properties: {
            name: {
              type: "string",
              minLength: 1,
            },
            duration: {
              type: "number",
              minimum: 0,
            },
            sample: {
              type: "number",
              exclusiveMinimum: 0,
            },
            speed: {
              type: "number",
              exclusiveMinimum: 0,
            },
            wrapMode: {
              type: "string",
              enum: [
                "Default",
                "Normal",
                "Reverse",
                "Loop",
                "LoopReverse",
                "PingPong",
                "PingPongReverse",
              ],
            },
          },
          required: [],
          additionalProperties: false,
        },
        changes: {
          type: "array",
          minItems: 1,
          maxItems: 10000,
          items: {
            anyOf: [
              {
                type: "object",
                properties: {
                  op: {
                    const: "configure",
                  },
                  clip: {
                    type: "object",
                    properties: {
                      name: {
                        type: "string",
                        minLength: 1,
                      },
                      duration: {
                        type: "number",
                        minimum: 0,
                      },
                      sample: {
                        type: "number",
                        exclusiveMinimum: 0,
                      },
                      speed: {
                        type: "number",
                        exclusiveMinimum: 0,
                      },
                      wrapMode: {
                        type: "string",
                        enum: [
                          "Default",
                          "Normal",
                          "Reverse",
                          "Loop",
                          "LoopReverse",
                          "PingPong",
                          "PingPongReverse",
                        ],
                      },
                    },
                    required: [],
                    additionalProperties: false,
                  },
                },
                required: ["op", "clip"],
                additionalProperties: false,
              },
              {
                type: "object",
                properties: {
                  op: {
                    const: "add_track",
                  },
                  track: {
                    type: "object",
                    properties: {
                      kind: {
                        enum: ["real", "vector", "quat", "color", "size", "object"],
                      },
                      path: {
                        type: "array",
                        minItems: 1,
                        items: {
                          anyOf: [
                            {
                              type: "object",
                              properties: {
                                kind: {
                                  const: "hierarchy",
                                },
                                value: {
                                  type: "string",
                                },
                              },
                              required: ["kind", "value"],
                              additionalProperties: false,
                            },
                            {
                              type: "object",
                              properties: {
                                kind: {
                                  const: "component",
                                },
                                value: {
                                  type: "string",
                                  minLength: 1,
                                },
                              },
                              required: ["kind", "value"],
                              additionalProperties: false,
                            },
                            {
                              type: "object",
                              properties: {
                                kind: {
                                  const: "property",
                                },
                                value: {
                                  type: "string",
                                  minLength: 1,
                                },
                              },
                              required: ["kind", "value"],
                              additionalProperties: false,
                            },
                            {
                              type: "object",
                              properties: {
                                kind: {
                                  const: "element",
                                },
                                value: {
                                  type: "integer",
                                  minimum: 0,
                                },
                              },
                              required: ["kind", "value"],
                              additionalProperties: false,
                            },
                          ],
                        },
                      },
                      componentsCount: {
                        type: "integer",
                        minimum: 2,
                        maximum: 4,
                      },
                      channels: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            index: {
                              type: "integer",
                              minimum: 0,
                            },
                            keys: {
                              type: "array",
                              items: {
                                type: "object",
                                properties: {
                                  time: {
                                    type: "number",
                                    minimum: 0,
                                  },
                                  value: {},
                                  interpolation: {
                                    enum: ["constant", "linear", "cubic", "slerp"],
                                  },
                                  leftTangent: {
                                    type: "number",
                                  },
                                  rightTangent: {
                                    type: "number",
                                  },
                                  leftTangentWeight: {
                                    type: "number",
                                    minimum: 0,
                                  },
                                  rightTangentWeight: {
                                    type: "number",
                                    minimum: 0,
                                  },
                                  tangentWeightMode: {
                                    type: "integer",
                                    minimum: 0,
                                    maximum: 3,
                                  },
                                },
                                required: ["time", "value"],
                                additionalProperties: false,
                              },
                            },
                          },
                          required: ["index", "keys"],
                          additionalProperties: false,
                        },
                      },
                    },
                    required: ["kind", "path"],
                    additionalProperties: false,
                  },
                },
                required: ["op", "track"],
                additionalProperties: false,
              },
              {
                type: "object",
                properties: {
                  op: {
                    const: "set_track",
                  },
                  index: {
                    type: "integer",
                    minimum: 0,
                  },
                  track: {
                    type: "object",
                    properties: {
                      kind: {
                        enum: ["real", "vector", "quat", "color", "size", "object"],
                      },
                      path: {
                        type: "array",
                        minItems: 1,
                        items: {
                          anyOf: [
                            {
                              type: "object",
                              properties: {
                                kind: {
                                  const: "hierarchy",
                                },
                                value: {
                                  type: "string",
                                },
                              },
                              required: ["kind", "value"],
                              additionalProperties: false,
                            },
                            {
                              type: "object",
                              properties: {
                                kind: {
                                  const: "component",
                                },
                                value: {
                                  type: "string",
                                  minLength: 1,
                                },
                              },
                              required: ["kind", "value"],
                              additionalProperties: false,
                            },
                            {
                              type: "object",
                              properties: {
                                kind: {
                                  const: "property",
                                },
                                value: {
                                  type: "string",
                                  minLength: 1,
                                },
                              },
                              required: ["kind", "value"],
                              additionalProperties: false,
                            },
                            {
                              type: "object",
                              properties: {
                                kind: {
                                  const: "element",
                                },
                                value: {
                                  type: "integer",
                                  minimum: 0,
                                },
                              },
                              required: ["kind", "value"],
                              additionalProperties: false,
                            },
                          ],
                        },
                      },
                      componentsCount: {
                        type: "integer",
                        minimum: 2,
                        maximum: 4,
                      },
                      channels: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            index: {
                              type: "integer",
                              minimum: 0,
                            },
                            keys: {
                              type: "array",
                              items: {
                                type: "object",
                                properties: {
                                  time: {
                                    type: "number",
                                    minimum: 0,
                                  },
                                  value: {},
                                  interpolation: {
                                    enum: ["constant", "linear", "cubic", "slerp"],
                                  },
                                  leftTangent: {
                                    type: "number",
                                  },
                                  rightTangent: {
                                    type: "number",
                                  },
                                  leftTangentWeight: {
                                    type: "number",
                                    minimum: 0,
                                  },
                                  rightTangentWeight: {
                                    type: "number",
                                    minimum: 0,
                                  },
                                  tangentWeightMode: {
                                    type: "integer",
                                    minimum: 0,
                                    maximum: 3,
                                  },
                                },
                                required: ["time", "value"],
                                additionalProperties: false,
                              },
                            },
                          },
                          required: ["index", "keys"],
                          additionalProperties: false,
                        },
                      },
                    },
                    required: ["kind", "path"],
                    additionalProperties: false,
                  },
                },
                required: ["op", "index", "track"],
                additionalProperties: false,
              },
              {
                type: "object",
                properties: {
                  op: {
                    const: "remove_track",
                  },
                  index: {
                    type: "integer",
                    minimum: 0,
                  },
                },
                required: ["op", "index"],
                additionalProperties: false,
              },
              {
                type: "object",
                properties: {
                  op: {
                    const: "upsert_key",
                  },
                  index: {
                    type: "integer",
                    minimum: 0,
                  },
                  channel: {
                    type: "integer",
                    minimum: 0,
                  },
                  key: {
                    type: "object",
                    properties: {
                      time: {
                        type: "number",
                        minimum: 0,
                      },
                      value: {},
                      interpolation: {
                        enum: ["constant", "linear", "cubic", "slerp"],
                      },
                      leftTangent: {
                        type: "number",
                      },
                      rightTangent: {
                        type: "number",
                      },
                      leftTangentWeight: {
                        type: "number",
                        minimum: 0,
                      },
                      rightTangentWeight: {
                        type: "number",
                        minimum: 0,
                      },
                      tangentWeightMode: {
                        type: "integer",
                        minimum: 0,
                        maximum: 3,
                      },
                    },
                    required: ["time", "value"],
                    additionalProperties: false,
                  },
                },
                required: ["op", "index", "channel", "key"],
                additionalProperties: false,
              },
              {
                type: "object",
                properties: {
                  op: {
                    const: "remove_key",
                  },
                  index: {
                    type: "integer",
                    minimum: 0,
                  },
                  channel: {
                    type: "integer",
                    minimum: 0,
                  },
                  keyIndex: {
                    type: "integer",
                    minimum: 0,
                  },
                },
                required: ["op", "index", "channel", "keyIndex"],
                additionalProperties: false,
              },
              {
                type: "object",
                properties: {
                  op: {
                    const: "add_event",
                  },
                  event: {
                    type: "object",
                    properties: {
                      time: {
                        type: "number",
                        minimum: 0,
                      },
                      func: {
                        type: "string",
                        minLength: 1,
                      },
                      params: {
                        type: "array",
                        items: {
                          type: "string",
                        },
                      },
                    },
                    required: ["time", "func", "params"],
                    additionalProperties: false,
                  },
                },
                required: ["op", "event"],
                additionalProperties: false,
              },
              {
                type: "object",
                properties: {
                  op: {
                    const: "set_event",
                  },
                  index: {
                    type: "integer",
                    minimum: 0,
                  },
                  event: {
                    type: "object",
                    properties: {
                      time: {
                        type: "number",
                        minimum: 0,
                      },
                      func: {
                        type: "string",
                        minLength: 1,
                      },
                      params: {
                        type: "array",
                        items: {
                          type: "string",
                        },
                      },
                    },
                    required: ["time", "func", "params"],
                    additionalProperties: false,
                  },
                },
                required: ["op", "index", "event"],
                additionalProperties: false,
              },
              {
                type: "object",
                properties: {
                  op: {
                    const: "remove_event",
                  },
                  index: {
                    type: "integer",
                    minimum: 0,
                  },
                },
                required: ["op", "index"],
                additionalProperties: false,
              },
            ],
          },
        },
        expectedClipRevision: {
          type: "string",
          minLength: 1,
        },
        expectedRevision: {
          type: "string",
          minLength: 1,
        },
        node: {
          type: "string",
          minLength: 1,
        },
        component: {
          type: "string",
          minLength: 1,
        },
        bindingMode: {
          enum: ["append", "replace"],
          default: "append",
        },
        defaultClip: {
          type: "boolean",
        },
        playOnLoad: {
          type: "boolean",
        },
        force: {
          type: "boolean",
        },
        part: {
          enum: ["summary", "tracks", "keys", "events"],
          default: "summary",
        },
        track: {
          type: "integer",
          minimum: 0,
        },
        channel: {
          type: "integer",
          minimum: 0,
        },
        cursor: {
          type: "string",
          minLength: 1,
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
        resultHandle: {
          type: "string",
          minLength: 1,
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
                enum: ["get", "edit", "copy", "delete", "bind", "unbind"],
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
                const: "copy",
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
                const: "edit",
              },
            },
            required: ["action"],
          },
          then: {
            required: ["expectedClipRevision", "changes"],
          },
        },
        {
          if: {
            properties: {
              action: {
                enum: ["bind", "unbind"],
              },
            },
            required: ["action"],
          },
          then: {
            anyOf: [
              {
                required: ["node"],
              },
              {
                required: ["component"],
              },
            ],
          },
        },
      ],
    },
  },
];
