import type { ToolDefinition, Schema } from "../../mcp/types";
const number = { type: "number" },
  integer = { type: "integer", minimum: 0 },
  string = { type: "string", minLength: 1 };
const object = (properties: Record<string, Schema>, required: string[] = []) => ({
  type: "object" as const,
  properties,
  required,
  additionalProperties: false,
});
const config = object({
  tileSize: { type: "number", minimum: 0.01, maximum: 10000 },
  blockCount: {
    type: "array",
    items: { type: "integer", minimum: 1, maximum: 64 },
    minItems: 2,
    maxItems: 2,
  },
  weightMapSize: { enum: [4, 8, 16, 32, 64, 128, 256, 512, 1024] },
  lightMapSize: { enum: [4, 8, 16, 32, 64, 128, 256, 512, 1024] },
});
const region = object(
  {
    x: integer,
    y: integer,
    width: { type: "integer", minimum: 1 },
    height: { type: "integer", minimum: 1 },
  },
  ["x", "y", "width", "height"],
);
const brush = {
  x: number,
  y: number,
  radius: { type: "number", exclusiveMinimum: 0 },
  strength: { type: "number", minimum: 0 },
  falloff: { type: "number", minimum: 0, maximum: 1 },
};
const layer = object(
  {
    slot: { type: "integer", minimum: 0, maximum: 255 },
    detailMap: string,
    normalMap: { type: "string" },
    tileSize: { type: "number", exclusiveMinimum: 0 },
    roughness: { type: "number", minimum: 0, maximum: 1 },
    metallic: { type: "number", minimum: 0, maximum: 1 },
  },
  ["slot", "detailMap", "normalMap", "tileSize", "roughness", "metallic"],
);
export const toolDefinitions: ToolDefinition[] = [
  {
    name: "manage_terrain",
    description:
      "Manage standalone Creator 3.8.8 V8 .terrain assets: create/get/edit/copy/delete/bind. edit requires expectedTerrainRevision from get; changes commit together, asset edits are NOT scene undo. Close scenes/prefabs referencing the asset before edit. Heights use vertex-grid indices and meters; weights use global weight-grid indices and byte channels 0..255. Sculpt/paint coordinates and radius use terrain-local X/Z meters (y means Z), not world or screen coordinates. Assign up to four layer slots per block before paint. get pages heights/weights/layers/blocks; use small regions. configure preserves overlapping grid samples and nearest-resamples block weights; shrinking discards out-of-bounds data. bind adds cc.Terrain to an existing node; existing components should use set_properties. Lightmap size config does not bake lighting.",
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    inputSchema: {
      ...object(
        {
          action: { enum: ["create", "get", "edit", "copy", "delete", "bind"] },
          asset: string,
          url: string,
          node: string,
          config,
          expectedRevision: string,
          expectedTerrainRevision: string,
          operationId: string,
          force: { type: "boolean" },
          part: { enum: ["summary", "heights", "weights", "layers", "blocks"] },
          region,
          cursor: string,
          limit: { type: "integer", minimum: 1, maximum: 1000 },
          maxBytes: { type: "integer", minimum: 1024, maximum: 65536 },
          resultHandle: string,
          changes: {
            type: "array",
            minItems: 1,
            maxItems: 64,
            items: {
              oneOf: [
                object({ op: { const: "configure" }, config }, ["op", "config"]),
                object(
                  {
                    op: { const: "heights" },
                    region,
                    values: {
                      type: "array",
                      minItems: 1,
                      maxItems: 65536,
                      items: { type: "number", minimum: -256, maximum: 255.9921875 },
                    },
                  },
                  ["op", "region", "values"],
                ),
                object(
                  {
                    op: { const: "sculpt" },
                    mode: { enum: ["raise", "lower", "flatten", "smooth"] },
                    ...brush,
                    height: number,
                  },
                  ["op", "mode", "x", "y", "radius", "strength"],
                ),
                object(
                  {
                    op: { const: "paint" },
                    ...brush,
                    slot: { type: "integer", minimum: 0, maximum: 255 },
                  },
                  ["op", "x", "y", "radius", "strength", "slot"],
                ),
                object({ op: { const: "layer" }, layer }, ["op", "layer"]),
                object(
                  {
                    op: { const: "remove_layer" },
                    slot: { type: "integer", minimum: 0, maximum: 255 },
                  },
                  ["op", "slot"],
                ),
                object(
                  {
                    op: { const: "block_layers" },
                    x: integer,
                    y: integer,
                    layers: {
                      type: "array",
                      minItems: 4,
                      maxItems: 4,
                      items: { type: "integer", minimum: -1, maximum: 255 },
                    },
                  },
                  ["op", "x", "y", "layers"],
                ),
              ],
            },
          },
        },
        ["action"],
      ),
      allOf: [
        {
          if: { properties: { action: { const: "create" } }, required: ["action"] },
          then: { required: ["url"] },
        },
        {
          if: {
            properties: { action: { enum: ["get", "edit", "copy", "delete", "bind"] } },
            required: ["action"],
          },
          then: { required: ["asset"] },
        },
        {
          if: { properties: { action: { const: "edit" } }, required: ["action"] },
          then: { required: ["expectedTerrainRevision", "changes"] },
        },
        {
          if: { properties: { action: { const: "copy" } }, required: ["action"] },
          then: { required: ["url"] },
        },
        {
          if: { properties: { action: { const: "bind" } }, required: ["action"] },
          then: { required: ["node"] },
        },
      ],
    },
  },
];
