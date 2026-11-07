import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { hash } from "../../mcp/contract";
import { Fault } from "../../shared/errors";
import type { projectFile } from "../../shared/files";
export class AssetState {
  private files = new Map<
    string,
    {
      stamp: string;
      hash: string;
    }
  >();
  constructor(
    private root: string,
    private resolve: typeof projectFile,
  ) {}
  private stamp(stat: fs.BigIntStats): string {
    return [stat.size, stat.mtimeNs, stat.ctimeNs, stat.ino].join(":");
  }
  async read(input: string): Promise<string> {
    const file = this.resolve(this.root, input),
      before = await fs.promises.stat(file, { bigint: true }),
      stamp = this.stamp(before),
      cached = this.files.get(file);
    if (cached?.stamp === stamp) {
      return cached.hash;
    }
    let digest: string;
    if (/\.(?:scene|prefab|meta|json|mtl|pmtl|anim)$/i.test(file) && before.size <= 16777216n) {
      const bytes = await fs.promises.readFile(file);
      try {
        digest = hash(JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, "")));
      } catch {
        digest = crypto.createHash("sha256").update(bytes).digest("hex");
      }
    } else {
      const content = crypto.createHash("sha256");
      for await (const chunk of fs.createReadStream(file) as AsyncIterable<Buffer>) {
        content.update(chunk);
      }
      digest = content.digest("hex");
    }
    if (this.stamp(await fs.promises.stat(file, { bigint: true })) !== stamp) {
      throw new Fault("STATE_CHANGED", "Asset changed while sampling");
    }
    this.files.set(file, { stamp, hash: digest });
    return digest;
  }
  async snapshot(): Promise<string> {
    const directory = path.join(this.root, "assets"),
      entries: Array<[string, string]> = [],
      visited = new Set<string>(),
      seen = new Set<string>();
    const walk = async (dir: string): Promise<void> => {
      const real = await fs.promises.realpath(this.resolve(this.root, dir));
      if (visited.has(real)) {
        return;
      }
      visited.add(real);
      for (const entry of await fs.promises.readdir(dir, { withFileTypes: true })) {
        const file = this.resolve(this.root, path.join(dir, entry.name)),
          stat = await fs.promises.stat(file);
        if (stat.isDirectory()) {
          await walk(file);
        } else if (stat.isFile()) {
          seen.add(file);
          entries.push([path.relative(this.root, file).replace(/\\/g, "/"), await this.read(file)]);
        }
      }
    };
    if (fs.existsSync(directory)) {
      await walk(directory);
    }
    for (const key of this.files.keys()) {
      if (!seen.has(key)) {
        this.files.delete(key);
      }
    }
    entries.sort((a, b) => a[0].localeCompare(b[0], "en"));
    return hash(entries);
  }
}
