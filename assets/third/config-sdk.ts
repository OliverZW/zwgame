export const ENABLE_MEMORY_ENCRYPTION = true;

/** Standalone ES2015 / TypeScript 4.1 runtime. No platform imports. */
export interface LoadOptions {
  mode?: 'all' | 'lazy';
  /** Must return cryptographically secure random bytes of exactly length. */
  randomBytes?: (length: number) => Uint8Array;
}
export interface FieldSchema { name: string; tag: number; array: boolean; indexed: boolean; enumName: string | null; }
export interface TableSchema { name: string; kind: number; fields: FieldSchema[]; }
export interface ConfigSchema { side: number; hash: string; tables: TableSchema[]; enums: { [name: string]: number[] }; }
type Scalar = number | boolean | string;
interface Directory { rowCount: number; offset: number; length: number; }
export interface LoadedTable { readonly rowCount: number; }
interface TableState extends LoadedTable { positions: number[][]; indices: Array<Map<Scalar, number> | undefined>; }

function fail(message: string): never { throw new Error('EXCFG: ' + message); }
function rotate(v: number, n: number): number { return (v << n) | (v >>> (32 - n)); }
function quarter(x: Int32Array, a: number, b: number, c: number, d: number): void {
  x[a] = (x[a] + x[b]) | 0; x[d] = rotate(x[d] ^ x[a], 16);
  x[c] = (x[c] + x[d]) | 0; x[b] = rotate(x[b] ^ x[c], 12);
  x[a] = (x[a] + x[b]) | 0; x[d] = rotate(x[d] ^ x[a], 8);
  x[c] = (x[c] + x[d]) | 0; x[b] = rotate(x[b] ^ x[c], 7);
}
/** RFC 8439 block primitive, also exported for standard-vector verification. */
export function chacha20Block(key: Uint8Array, nonce: Uint8Array, counter: number): Uint8Array {
  if (key.length !== 32 || nonce.length !== 12 || !Number.isInteger(counter) || counter < 0 || counter > 0xffffffff) fail('invalid ChaCha20 parameters');
  const state = new Int32Array(16);
  state.set([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574]);
  const kv = new DataView(key.buffer, key.byteOffset, key.byteLength);
  const nv = new DataView(nonce.buffer, nonce.byteOffset, nonce.byteLength);
  for (let i = 0; i < 8; i++) state[4 + i] = kv.getInt32(i * 4, true);
  state[12] = counter;
  for (let i = 0; i < 3; i++) state[13 + i] = nv.getInt32(i * 4, true);
  const x = new Int32Array(state);
  for (let i = 0; i < 10; i++) {
    quarter(x, 0, 4, 8, 12); quarter(x, 1, 5, 9, 13); quarter(x, 2, 6, 10, 14); quarter(x, 3, 7, 11, 15);
    quarter(x, 0, 5, 10, 15); quarter(x, 1, 6, 11, 12); quarter(x, 2, 7, 8, 13); quarter(x, 3, 4, 9, 14);
  }
  const result = new Uint8Array(64), view = new DataView(result.buffer);
  for (let i = 0; i < 16; i++) view.setInt32(i * 4, (x[i] + state[i]) | 0, true);
  x.fill(0); state.fill(0);
  return result;
}
function systemRandom(length: number): Uint8Array {
  const host = globalThis as unknown as { crypto?: { getRandomValues(array: Uint8Array): Uint8Array } };
  if (!host.crypto || typeof host.crypto.getRandomValues !== 'function') fail('secure randomness unavailable; provide options.randomBytes');
  return host.crypto.getRandomValues(new Uint8Array(length));
}
class ByteStore {
  private readonly bytes: Uint8Array;
  private readonly key?: Uint8Array;
  private readonly nonce?: Uint8Array;
  // Cache key-derived stream bytes, never decrypted configuration values.
  private streamBlock = -1;
  private stream?: Uint8Array;
  readonly length: number;
  constructor(input: Uint8Array, random?: (length: number) => Uint8Array) {
    this.length = input.length;
    if (this.length > 0xffffffff) fail('bin exceeds uint32');
    this.bytes = new Uint8Array(input);
    if (ENABLE_MEMORY_ENCRYPTION) {
      const provider = random || systemRandom;
      const seed = provider(44);
      if (!(seed instanceof Uint8Array) || seed.length !== 44) fail('randomBytes must return exactly the requested bytes');
      this.key = new Uint8Array(seed.subarray(0, 32));
      this.nonce = new Uint8Array(seed.subarray(32));
      seed.fill(0);
      this.xor(this.bytes, 0);
    }
  }
  private xor(bytes: Uint8Array, offset: number): void {
    if (!this.key || !this.nonce) return;
    let done = 0;
    while (done < bytes.length) {
      const absolute = offset + done, inBlock = absolute % 64;
      const blockIndex = Math.floor(absolute / 64);
      if (this.streamBlock !== blockIndex || !this.stream) {
        if (this.stream) this.stream.fill(0);
        this.stream = chacha20Block(this.key, this.nonce, blockIndex);
        this.streamBlock = blockIndex;
      }
      const block = this.stream;
      const take = Math.min(64 - inBlock, bytes.length - done);
      for (let i = 0; i < take; i++) bytes[done + i] ^= block[inBlock + i];
      done += take;
    }
  }
  check(offset: number, size: number, limit: number = this.length): void {
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset < 0 || size < 0 || offset + size > limit || limit > this.length) fail('truncated bin or invalid offset');
  }
  read(offset: number, size: number): Uint8Array {
    this.check(offset, size);
    const copy = this.bytes.slice(offset, offset + size);
    this.xor(copy, offset);
    return copy;
  }
  u8(offset: number): number { const b = this.read(offset, 1); const v = b[0]; b.fill(0); return v; }
  u32(offset: number): number { const b = this.read(offset, 4); const v = new DataView(b.buffer).getUint32(0, true); b.fill(0); return v; }
  number(offset: number, float: boolean): number {
    const b = this.read(offset, 4), view = new DataView(b.buffer);
    const value = float ? view.getFloat32(0, true) : view.getInt32(0, true);
    b.fill(0);
    if (!Number.isFinite(value)) fail('non-finite float32');
    return value;
  }
}

/** Strict UTF-8 decoder independent of TextDecoder availability on game platforms. */
function utf8(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length;) {
    const first = bytes[i++]; let cp = first, extra = 0, min = 0;
    if (first <= 0x7f) { parts.push(String.fromCharCode(first)); continue; }
    if (first >= 0xc2 && first <= 0xdf) { cp = first & 31; extra = 1; min = 0x80; }
    else if (first >= 0xe0 && first <= 0xef) { cp = first & 15; extra = 2; min = 0x800; }
    else if (first >= 0xf0 && first <= 0xf4) { cp = first & 7; extra = 3; min = 0x10000; }
    else fail('invalid UTF-8');
    if (i + extra > bytes.length) fail('truncated UTF-8');
    for (let j = 0; j < extra; j++) { const next = bytes[i++]; if ((next & 0xc0) !== 0x80) fail('invalid UTF-8 continuation'); cp = (cp << 6) | (next & 63); }
    if (cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) fail('invalid UTF-8 codepoint');
    if (cp <= 0xffff) parts.push(String.fromCharCode(cp));
    else { cp -= 0x10000; parts.push(String.fromCharCode(0xd800 + (cp >>> 10), 0xdc00 + (cp & 1023))); }
  }
  return parts.join('');
}

export class ConfigRuntime {
  private readonly store: ByteStore;
  private readonly directory: Directory[] = [];
  private readonly strings: Array<{ offset: number; length: number }> = [];
  private readonly loaded: Array<TableState | undefined> = [];
  private readonly factories: Array<(() => unknown) | undefined> = [];
  private readonly objects: Array<unknown> = [];
  constructor(input: Uint8Array, private readonly schema: ConfigSchema, options: LoadOptions = {}) {
    if (!(input instanceof Uint8Array)) fail('input must be Uint8Array');
    if (options.mode !== undefined && options.mode !== 'all' && options.mode !== 'lazy') fail('unknown loading mode');
    this.store = new ByteStore(input, options.randomBytes);
    this.header();
  }
  private header(): void {
    const s = this.store; s.check(0, 64);
    const magic = [69, 88, 67, 70, 71, 0, 0, 0];
    for (let i = 0; i < magic.length; i++) if (s.u8(i) !== magic[i]) fail('invalid magic');
    if (s.u32(8) !== 1) fail('unsupported protocol version');
    if (s.u32(12) !== this.schema.side) fail('client/server mismatch');
    const count = s.u32(16), poolCount = s.u32(20);
    if (count !== this.schema.tables.length) fail('table count mismatch');
    const hashBytes = s.read(24, 32);
    let hash = ''; for (let i = 0; i < hashBytes.length; i++) hash += ('0' + hashBytes[i].toString(16)).slice(-2);
    hashBytes.fill(0);
    if (hash !== this.schema.hash) fail('schema hash mismatch');
    let p = s.u32(56); const poolOffset = s.u32(60);
    if (p !== 64 || poolOffset < 64 || poolOffset > s.length) fail('invalid directory offset');
    if (count > Math.floor((poolOffset - p) / 24)) fail('invalid table count');
    // Directory names are checked after the pool offsets have been scanned.
    const metadata: Array<{ name: number; fields: Array<{ name: number; enumName: number }> }> = [];
    for (let ti = 0; ti < count; ti++) {
      s.check(p, 24, poolOffset);
      const expected = this.schema.tables[ti], name = s.u32(p), kind = s.u8(p + 4);
      if (kind !== expected.kind || s.u8(p + 5) || s.u8(p + 6) || s.u8(p + 7)) fail('table kind/reserved bytes mismatch');
      const rowCount = s.u32(p + 8), fields = s.u32(p + 12), offset = s.u32(p + 16), length = s.u32(p + 20);
      if (fields !== expected.fields.length || (kind === 2 && rowCount !== 1)) fail('field/row count mismatch');
      s.check(offset, length);
      this.directory.push({ rowCount, offset, length }); p += 24;
      const fm: Array<{ name: number; enumName: number }> = [];
      for (let fi = 0; fi < fields; fi++) {
        s.check(p, 12, poolOffset); const f = expected.fields[fi];
        if (s.u8(p + 4) !== f.tag || s.u8(p + 5) !== Number(f.array) || s.u8(p + 6) !== Number(f.indexed) || s.u8(p + 7) !== 0) fail('field schema mismatch');
        fm.push({ name: s.u32(p), enumName: s.u32(p + 8) }); p += 12;
      }
      metadata.push({ name, fields: fm });
    }
    if (p !== poolOffset) fail('unexpected directory bytes');
    if (poolCount > Math.floor((s.length - p) / 4)) fail('invalid string count');
    for (let i = 0; i < poolCount; i++) {
      const length = s.u32(p); p += 4; s.check(p, length);
      this.strings.push({ offset: p, length });
      this.string(i); // validate UTF-8 without retaining plaintext
      p += length;
    }
    for (let ti = 0; ti < count; ti++) {
      const d = this.directory[ti], t = this.schema.tables[ti], m = metadata[ti];
      if (d.offset !== p) fail('overlapping or unordered table data');
      p += d.length;
      if (this.string(m.name) !== t.name) fail('table name mismatch');
      for (let fi = 0; fi < t.fields.length; fi++) {
        const f = t.fields[fi], mf = m.fields[fi];
        if (this.string(mf.name) !== f.name || (f.enumName === null ? mf.enumName !== 0xffffffff : this.string(mf.enumName) !== f.enumName)) fail('field name/enum mismatch');
      }
    }
    if (p !== s.length) fail('trailing bytes or truncated table data');
  }
  private string(id: number): string {
    if (!Number.isInteger(id) || id < 0 || id >= this.strings.length) fail('invalid string pool ID');
    const item = this.strings[id], bytes = this.store.read(item.offset, item.length);
    try { return utf8(bytes); } finally { bytes.fill(0); }
  }
  private scalar(offset: number, f: FieldSchema, limit: number): Scalar {
    this.store.check(offset, f.tag === 3 ? 1 : 4, limit);
    if (f.tag === 3) { const v = this.store.u8(offset); if (v > 1) fail('invalid bool encoding'); return v === 1; }
    if (f.tag === 4) return this.string(this.store.u32(offset));
    const value = this.store.number(offset, f.tag === 2);
    if (f.tag === 5 && (!f.enumName || !this.schema.enums[f.enumName] || this.schema.enums[f.enumName].indexOf(value) < 0)) fail('invalid enum value');
    return value;
  }
  table(index: number): LoadedTable {
    if (!Number.isInteger(index) || index < 0 || index >= this.directory.length) fail('invalid table ID');
    const old = this.loaded[index]; if (old) return old;
    const d = this.directory[index], fields = this.schema.tables[index].fields;
    const state: TableState = { rowCount: d.rowCount, positions: [], indices: fields.map(f => f.indexed ? new Map<Scalar, number>() : undefined) };
    let p = d.offset; const end = p + d.length;
    const minRow = fields.reduce((n, f) => n + (f.array || f.tag !== 3 ? 4 : 1), 0);
    if (minRow && d.rowCount > Math.floor(d.length / minRow)) fail('row count exceeds data size');
    for (let ri = 0; ri < d.rowCount; ri++) {
      const positions: number[] = [];
      for (let fi = 0; fi < fields.length; fi++) {
        const f = fields[fi]; positions.push(p);
        if (f.array) {
          this.store.check(p, 4, end); const count = this.store.u32(p); p += 4;
          const size = f.tag === 3 ? 1 : 4;
          if (count > Math.floor((end - p) / size)) fail('array count exceeds table size');
          for (let i = 0; i < count; i++) { this.scalar(p, f, end); p += size; }
        } else {
          const value = this.scalar(p, f, end), map = state.indices[fi];
          if (map) { if (map.has(value)) fail('duplicate index key'); map.set(value, ri); }
          p += f.tag === 3 ? 1 : 4;
        }
      }
      state.positions.push(positions);
    }
    if (p !== end) fail('unexpected table bytes');
    this.loaded[index] = state;
    return state;
  }
  value(table: number, row: number, field: number): Scalar | ReadonlyArray<Scalar> {
    this.table(table); const state = this.loaded[table] as TableState;
    if (!Number.isInteger(row) || row < 0 || row >= state.rowCount || !Number.isInteger(field) || field < 0 || field >= this.schema.tables[table].fields.length) fail('invalid row or field ID');
    const f = this.schema.tables[table].fields[field], end = this.directory[table].offset + this.directory[table].length;
    let p = state.positions[row][field];
    if (!f.array) return this.scalar(p, f, end);
    const count = this.store.u32(p); p += 4; const values: Scalar[] = [];
    for (let i = 0; i < count; i++) { values.push(this.scalar(p, f, end)); p += f.tag === 3 ? 1 : 4; }
    return Object.freeze(values);
  }
  find(table: number, field: number, key: Scalar): number | undefined {
    this.table(table); const state = this.loaded[table] as TableState, map = state.indices[field];
    if (!map) fail('field has no MakeIndex');
    const f = this.schema.tables[table].fields[field];
    const normalized = f.tag === 2 && typeof key === 'number' ? Math.fround(key) : key;
    return map.get(normalized);
  }
  register(index: number, factory: () => unknown): void {
    if (this.factories[index]) fail('duplicate table factory'); this.factories[index] = factory;
  }
  object(index: number): unknown {
    if (this.objects[index] !== undefined) return this.objects[index];
    const factory = this.factories[index]; if (!factory) fail('table factory missing');
    this.table(index);
    const value = factory(); this.objects[index] = value; return value;
  }
  loadAll(): void { for (let i = 0; i < this.directory.length; i++) this.object(i); }
}
