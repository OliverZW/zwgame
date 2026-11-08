// Creator 3.8.8 TerrainAsset native V8 format. No engine or editor code executes here.
import { check } from "../../shared/errors";
import type { TerrainChange, TerrainConfig, TerrainLayer, TerrainRegion } from "./requests";
export interface TerrainData extends TerrainConfig {
  sourceTileSize: number;
  heights: Uint16Array;
  normals: Float32Array;
  weights: Uint8Array;
  blocks: number[];
  layers: TerrainLayer[];
}
const V8 = 0x01010008,
  EMPTY = 0x01010111;
export const MAX_BYTES = 32 * 1024 * 1024;
export function engineTileSize(value: number): number {
  return Math.floor(value * 100) / 100;
}
export function dimensions(t: TerrainConfig) {
  return {
    width: t.blockCount[0] * 32 + 1,
    height: t.blockCount[1] * 32 + 1,
    weightWidth: t.blockCount[0] * t.weightMapSize,
    weightHeight: t.blockCount[1] * t.weightMapSize,
  };
}
export function validateConfig(c: TerrainConfig) {
  check(
    Number.isFinite(c.tileSize) && c.tileSize >= 0.01 && c.tileSize <= 10000,
    "OUT_OF_RANGE",
    "tileSize must be 0.01..10000",
  );
  check(
    c.blockCount.length === 2 &&
      c.blockCount.every((n) => Number.isInteger(n) && n >= 1 && n <= 64),
    "OUT_OF_RANGE",
    "blockCount must contain two integers in 1..64",
  );
  for (const n of [c.weightMapSize, c.lightMapSize])
    check(
      Number.isInteger(n) && n >= 4 && n <= 1024 && (n & (n - 1)) === 0,
      "OUT_OF_RANGE",
      "Map sizes must be powers of two in 4..1024",
    );
  const d = dimensions(c);
  check(
    d.width * d.height * 14 +
      d.weightWidth * d.weightHeight * 4 +
      c.blockCount[0] * c.blockCount[1] * 8 <
      MAX_BYTES - 65536,
    "INPUT_TOO_LARGE",
    "Terrain exceeds the 32 MiB resource budget",
  );
}
export function createData(config: Partial<TerrainConfig> = {}): TerrainData {
  const c: TerrainConfig = {
    tileSize: 1,
    blockCount: [1, 1],
    weightMapSize: 128,
    lightMapSize: 128,
    ...config,
  };
  validateConfig(c);
  const sourceTileSize = c.tileSize;
  c.tileSize = engineTileSize(sourceTileSize);
  validateConfig(c);
  const d = dimensions(c),
    heights = new Uint16Array(d.width * d.height),
    normals = new Float32Array(heights.length * 3),
    weights = new Uint8Array(d.weightWidth * d.weightHeight * 4);
  heights.fill(32768);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  for (let i = 0; i < weights.length; i += 4) weights[i] = 255;
  return {
    ...c,
    sourceTileSize,
    heights,
    normals,
    weights,
    blocks: new Array(c.blockCount[0] * c.blockCount[1] * 4).fill(-1),
    layers: [],
  };
}
export function decode(bytes: Buffer): TerrainData {
  check(bytes.length >= 4 && bytes.length <= MAX_BYTES, "INVALID_TERRAIN", "Invalid terrain size");
  let p = 0;
  function n(size: number, read: (offset: number) => number) {
    check(p + size <= bytes.length, "INVALID_TERRAIN", "Truncated terrain");
    const v = read(p);
    p += size;
    return v;
  }
  const i = () => n(4, (o) => bytes.readInt32LE(o)),
    s = () => n(2, (o) => bytes.readUInt16LE(o)),
    f = () => n(8, (o) => bytes.readDoubleLE(o));
  const version = i();
  if (version === EMPTY) return createData();
  check(
    version === V8,
    "UNSUPPORTED_TERRAIN_VERSION",
    "Only Creator V8 and empty terrain assets are writable",
    { version },
  );
  const c: TerrainConfig = {
    tileSize: f(),
    blockCount: [i(), i()],
    weightMapSize: s(),
    lightMapSize: s(),
  };
  validateConfig(c);
  const t = createData(c);
  function count(expected: number) {
    check(i() === expected, "INVALID_TERRAIN", "Unexpected terrain buffer length");
  }
  count(t.heights.length);
  for (let k = 0; k < t.heights.length; k++) t.heights[k] = s();
  const normalCount = i();
  check(
    normalCount === 0 || normalCount === t.normals.length,
    "INVALID_TERRAIN",
    "Unexpected terrain normal buffer length",
  );
  for (let k = 0; k < normalCount; k++) {
    const v = n(4, (o) => bytes.readFloatLE(o));
    check(Number.isFinite(v), "INVALID_TERRAIN", "Non-finite normal");
    t.normals[k] = v;
  }
  count(t.weights.length);
  for (let k = 0; k < t.weights.length; k++) t.weights[k] = n(1, (o) => bytes.readUInt8(o));
  count(t.blocks.length);
  for (let k = 0; k < t.blocks.length; k++) t.blocks[k] = n(2, (o) => bytes.readInt16LE(o));
  function str() {
    const len = i();
    check(
      len >= 0 && len <= 512 && p + len <= bytes.length,
      "INVALID_TERRAIN",
      "Invalid texture ID",
    );
    const v = bytes.subarray(p, p + len).toString("ascii");
    p += len;
    return v;
  }
  const layers = i();
  check(layers >= 0 && layers <= 256, "INVALID_TERRAIN", "Invalid layer count");
  for (let k = 0; k < layers; k++)
    t.layers.push({
      slot: i(),
      tileSize: f(),
      detailMap: str(),
      normalMap: str(),
      roughness: f(),
      metallic: f(),
    });
  check(
    new Set(t.layers.map((l) => l.slot)).size === layers,
    "INVALID_TERRAIN",
    "Duplicate layers",
  );
  for (const l of t.layers) validateLayer(l);
  check(
    t.blocks.every((v) => v === -1 || t.layers.some((l) => l.slot === v)),
    "INVALID_TERRAIN",
    "Unknown block layer",
  );
  if (!normalCount) rebuildNormals(t);
  return t;
}
export function encode(t: TerrainData): Buffer {
  const b = Buffer.alloc(MAX_BYTES);
  let p = 0;
  const i = (v: number) => {
      b.writeInt32LE(v, p);
      p += 4;
    },
    s = (v: number) => {
      b.writeUInt16LE(v & 65535, p);
      p += 2;
    },
    f = (v: number) => {
      b.writeDoubleLE(v, p);
      p += 8;
    };
  const str = (v: string) => {
    i(v.length);
    p += b.write(v, p, "ascii");
  };
  i(V8);
  check(
    engineTileSize(t.sourceTileSize) === t.tileSize,
    "INVALID_TERRAIN",
    "Terrain tile size is inconsistent with its native source",
  );
  f(t.sourceTileSize);
  t.blockCount.forEach(i);
  s(t.weightMapSize);
  s(t.lightMapSize);
  i(t.heights.length);
  t.heights.forEach(s);
  i(t.normals.length);
  for (const v of t.normals) {
    b.writeFloatLE(v, p);
    p += 4;
  }
  i(t.weights.length);
  for (const v of t.weights) b[p++] = v;
  i(t.blocks.length);
  t.blocks.forEach(s);
  i(t.layers.length);
  for (const l of t.layers) {
    i(l.slot);
    f(l.tileSize);
    str(l.detailMap);
    str(l.normalMap);
    f(l.roughness);
    f(l.metallic);
  }
  let size = 2048;
  while (size < p) size *= 2;
  check(size <= MAX_BYTES, "INPUT_TOO_LARGE", "Encoded terrain exceeds budget");
  return Buffer.from(b.subarray(0, size));
}
function validateLayer(l: TerrainLayer) {
  check(
    Number.isInteger(l.slot) &&
      l.slot >= 0 &&
      l.slot < 256 &&
      l.detailMap.length > 0 &&
      l.detailMap.length <= 128 &&
      l.normalMap.length <= 128,
    "INVALID_TERRAIN_LAYER",
    "Invalid layer slot or texture UUID",
  );
  check(
    Number.isFinite(l.tileSize) &&
      l.tileSize > 0 &&
      [l.roughness, l.metallic].every((v) => Number.isFinite(v) && v >= 0 && v <= 1),
    "INVALID_TERRAIN_LAYER",
    "Invalid layer parameters",
  );
}
export function region(r: TerrainRegion | undefined, width: number, height: number): TerrainRegion {
  const v = r || { x: 0, y: 0, width, height };
  check(
    [v.x, v.y, v.width, v.height].every(Number.isInteger) &&
      v.x >= 0 &&
      v.y >= 0 &&
      v.width > 0 &&
      v.height > 0 &&
      v.x + v.width <= width &&
      v.y + v.height <= height,
    "OUT_OF_RANGE",
    "Region must lie inside the terrain grid",
  );
  return v;
}
function height(v: number) {
  check(
    Number.isFinite(v) && v >= -256 && v <= 255.9921875,
    "OUT_OF_RANGE",
    "Height must be -256..255.9921875",
  );
  return Math.floor(32768 + v * 128);
}
export function rebuildNormals(t: TerrainData) {
  const d = dimensions(t),
    h = (x: number, y: number) =>
      (t.heights[
        Math.max(0, Math.min(d.height - 1, y)) * d.width + Math.max(0, Math.min(d.width - 1, x))
      ] -
        32768) /
      128;
  for (let y = 0; y < d.height; y++)
    for (let x = 0; x < d.width; x++) {
      const dx =
          (h(x + 1, y) - h(x - 1, y)) / ((x === 0 || x === d.width - 1 ? 1 : 2) * t.tileSize),
        dz = (h(x, y + 1) - h(x, y - 1)) / ((y === 0 || y === d.height - 1 ? 1 : 2) * t.tileSize),
        len = Math.hypot(dx, 1, dz),
        p = (y * d.width + x) * 3;
      t.normals[p] = -dx / len;
      t.normals[p + 1] = 1 / len;
      t.normals[p + 2] = -dz / len;
    }
}
export function change(t: TerrainData, c: TerrainChange): TerrainData {
  const d = dimensions(t);
  if (c.op === "configure") {
    const next = createData({ ...t, ...c.config, tileSize: c.config.tileSize ?? t.sourceTileSize }),
      nd = dimensions(next);
    next.layers = t.layers.map((l) => ({ ...l }));
    for (let y = 0; y < Math.min(d.height, nd.height); y++)
      for (let x = 0; x < Math.min(d.width, nd.width); x++)
        next.heights[y * nd.width + x] = t.heights[y * d.width + x];
    for (let y = 0; y < Math.min(t.blockCount[1], next.blockCount[1]); y++)
      for (let x = 0; x < Math.min(t.blockCount[0], next.blockCount[0]); x++) {
        for (let k = 0; k < 4; k++)
          next.blocks[(y * next.blockCount[0] + x) * 4 + k] =
            t.blocks[(y * t.blockCount[0] + x) * 4 + k];
        for (let v = 0; v < next.weightMapSize; v++)
          for (let u = 0; u < next.weightMapSize; u++) {
            const old =
                ((y * t.weightMapSize +
                  Math.min(
                    t.weightMapSize - 1,
                    Math.floor((v * t.weightMapSize) / next.weightMapSize),
                  )) *
                  d.weightWidth +
                  x * t.weightMapSize +
                  Math.min(
                    t.weightMapSize - 1,
                    Math.floor((u * t.weightMapSize) / next.weightMapSize),
                  )) *
                4,
              dest =
                ((y * next.weightMapSize + v) * nd.weightWidth + x * next.weightMapSize + u) * 4;
            next.weights.set(t.weights.subarray(old, old + 4), dest);
          }
      }
    rebuildNormals(next);
    return next;
  }
  if (c.op === "heights") {
    const r = region(c.region, d.width, d.height);
    check(
      c.values.length === r.width * r.height,
      "INVALID_ARGUMENT",
      "Height value count must match region",
    );
    const values = c.values.map(height);
    let k = 0;
    for (let y = r.y; y < r.y + r.height; y++)
      for (let x = r.x; x < r.x + r.width; x++) t.heights[y * d.width + x] = values[k++];
    rebuildNormals(t);
    return t;
  }
  if (c.op === "layer") {
    validateLayer(c.layer);
    t.layers = t.layers.filter((l) => l.slot !== c.layer.slot);
    t.layers.push({ ...c.layer });
    t.layers.sort((a, b) => a.slot - b.slot);
    return t;
  }
  if (c.op === "remove_layer") {
    check(!t.blocks.includes(c.slot), "RESOURCE_IN_USE", "Remove layer from all blocks first");
    t.layers = t.layers.filter((l) => l.slot !== c.slot);
    return t;
  }
  if (c.op === "block_layers") {
    region({ x: c.x, y: c.y, width: 1, height: 1 }, t.blockCount[0], t.blockCount[1]);
    check(
      c.layers.length === 4 &&
        c.layers.every((s) => s === -1 || t.layers.some((l) => l.slot === s)) &&
        new Set(c.layers.filter((s) => s !== -1)).size === c.layers.filter((s) => s !== -1).length,
      "INVALID_TERRAIN_LAYER",
      "Specify four slots; use -1 for empty slots",
    );
    const base = (c.y * t.blockCount[0] + c.x) * 4,
      old = t.blocks.slice(base, base + 4);
    // Preserve channel meaning when slots are reordered; removed weights go to first remaining layer.
    for (let y = 0; y < t.weightMapSize; y++)
      for (let x = 0; x < t.weightMapSize; x++) {
        const p = ((c.y * t.weightMapSize + y) * d.weightWidth + c.x * t.weightMapSize + x) * 4,
          v = [0, 0, 0, 0];
        for (let k = 0; k < 4; k++) {
          const target = c.layers.indexOf(old[k]);
          if (old[k] !== -1 && target >= 0) v[target] += t.weights[p + k];
        }
        const first = c.layers.findIndex((s) => s !== -1);
        if (first >= 0) v[first] += 255 - v.reduce((a, b) => a + b, 0);
        else v[0] = 255;
        t.weights.set(v, p);
      }
    t.blocks.splice(base, 4, ...c.layers);
    return t;
  }
  const paint = c.op === "paint",
    brush = c;
  check(
    [brush.x, brush.y, brush.radius, brush.strength, brush.falloff ?? 1].every(Number.isFinite) &&
      brush.radius > 0 &&
      brush.strength >= 0 &&
      (brush.falloff ?? 1) >= 0 &&
      (brush.falloff ?? 1) <= 1,
    "INVALID_ARGUMENT",
    "Invalid brush parameters",
  );
  if (paint)
    check(
      c.strength <= 1 && t.layers.some((l) => l.slot === c.slot),
      "INVALID_TERRAIN_LAYER",
      "Paint requires existing layer and strength 0..1",
    );
  else if (c.mode === "flatten") {
    height(c.height!);
    check(c.strength <= 1, "OUT_OF_RANGE", "Flatten strength must be 0..1");
  } else if (c.mode === "smooth")
    check(c.strength <= 1, "OUT_OF_RANGE", "Smooth strength must be 0..1");
  const width = paint ? d.weightWidth : d.width,
    rows = paint ? d.weightHeight : d.height,
    step = paint ? (32 * t.tileSize) / t.weightMapSize : t.tileSize,
    before = new Uint16Array(t.heights),
    sample = (x: number, y: number) =>
      (before[
        Math.max(0, Math.min(d.height - 1, y)) * d.width + Math.max(0, Math.min(d.width - 1, x))
      ] -
        32768) /
      128;
  check(
    Math.min(width, Math.ceil((2 * c.radius) / step) + 1) *
      Math.min(rows, Math.ceil((2 * c.radius) / step) + 1) <=
      65536,
    "INPUT_TOO_LARGE",
    "Brush bounding region exceeds 65536 samples; split into smaller strokes",
  );
  for (
    let y = Math.max(0, Math.ceil((c.y - c.radius) / step));
    y <= Math.min(rows - 1, Math.floor((c.y + c.radius) / step));
    y++
  )
    for (
      let x = Math.max(0, Math.ceil((c.x - c.radius) / step));
      x <= Math.min(width - 1, Math.floor((c.x + c.radius) / step));
      x++
    ) {
      const dist = Math.hypot(x * step - c.x, y * step - c.y) / c.radius;
      if (dist > 1) continue;
      const fall = c.falloff ?? 1,
        amount = c.strength * (fall === 0 ? 1 : Math.min(1, (1 - dist) / fall));
      if (c.op === "paint") {
        const block =
            (Math.floor(y / t.weightMapSize) * t.blockCount[0] + Math.floor(x / t.weightMapSize)) *
            4,
          channel = t.blocks.slice(block, block + 4).indexOf(c.slot);
        check(
          channel >= 0,
          "TERRAIN_LAYER_NOT_ASSIGNED",
          "Assign paint layer to every touched block first",
        );
        const p = (y * width + x) * 4,
          values = Array.from(t.weights.subarray(p, p + 4)).map((v, k) =>
            k === channel ? v + (255 - v) * amount : v * (1 - amount),
          );
        const rounded = values.map(Math.floor);
        rounded[channel] += 255 - rounded.reduce((a, b) => a + b, 0);
        t.weights.set(rounded, p);
      } else {
        const h = sample(x, y);
        let v = h;
        if (c.mode === "raise") v += amount;
        else if (c.mode === "lower") v -= amount;
        else if (c.mode === "flatten") v += (c.height! - h) * Math.min(1, amount);
        else {
          let sum = 0;
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += sample(x + i, y + j);
          v += (sum / 9 - h) * amount;
        }
        t.heights[y * width + x] = height(Math.max(-256, Math.min(255.9921875, v)));
      }
    }
  if (!paint) rebuildNormals(t);
  return t;
}
