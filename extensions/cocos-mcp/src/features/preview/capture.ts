import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { PNG } from "pngjs";
import type { PersistenceChanges } from "../../editor/context-state";
import type { EditorGateway } from "../../editor/gateway";
import { check, text as requiredText } from "../../shared/errors";
import { projectFile } from "../../shared/files";
import type { Results } from "../../shared/results";
import type { Mutation } from "../../shared/types";
import type { Assets } from "../assets/service";
import type { PreviewArgs } from "./requests";
export interface PrefabCaptureDependencies {
  persistence: PersistenceChanges | null;
  asset: Assets["asset"];
  results: Results;
  root: string;
  scene: EditorGateway["scene"];
  script: EditorGateway["script"];
}
export class PrefabCapture {
  constructor(private deps: PrefabCaptureDependencies) {}
  screenshots(a: PreviewArgs): Mutation {
    const directory = path.join(this.deps.root, "temp", "cocos-mcp", "screenshots");
    if (fs.existsSync(directory)) {
      projectFile(this.deps.root, directory);
    }
    if (a.action === "list") {
      return this.deps.results.page(
        fs.existsSync(directory)
          ? fs
              .readdirSync(directory)
              .filter(
                (x) =>
                  /^[0-9a-f-]{36}\.png$/i.test(x) &&
                  !fs.lstatSync(path.join(directory, x)).isSymbolicLink(),
              )
              .map((file) => ({
                file,
                bytes: fs.statSync(projectFile(this.deps.root, path.join(directory, file))).size,
              }))
          : [],
        a,
      );
    }
    check(
      /^[0-9a-f-]{36}\.png$/i.test(requiredText(a.file)),
      "INVALID_PATH",
      "Only generated screenshot basenames may be deleted",
    );
    const file = projectFile(this.deps.root, path.join(directory, requiredText(a.file)));
    check(
      path.dirname(fs.realpathSync(file)) === fs.realpathSync(directory),
      "INVALID_PATH",
      "Screenshot symlinks are not allowed",
    );
    const sidecar = fs.existsSync(file + ".json")
      ? projectFile(this.deps.root, file + ".json")
      : null;
    if (sidecar) {
      check(
        !fs.lstatSync(sidecar).isSymbolicLink(),
        "INVALID_PATH",
        "Screenshot sidecar symlinks are not allowed",
      );
    }
    fs.unlinkSync(file);
    if (sidecar) {
      fs.unlinkSync(sidecar);
    }
    this.deps.persistence?.deletedFiles.push(requiredText(a.file));
    return { deleted: a.file, saved: false, contentChanged: false };
  }
  async capture(a: PreviewArgs): Promise<Mutation> {
    const before = await this.deps.scene("query-current-scene");
    const info = await this.deps.asset(a.asset);
    check(info.url.endsWith(".prefab"), "TYPE_MISMATCH", "Expected Prefab");
    const frame = await this.deps.script("capture", { ...a, uuid: info.uuid });
    const image = new PNG({ width: frame.width, height: frame.height });
    image.data = Buffer.from(frame.rgba, "base64");
    if (frame.flipY) {
      const rowSize = frame.width * 4,
        data = Buffer.alloc(image.data.length);
      for (let y = 0; y < frame.height; y++) {
        image.data.copy(
          data,
          y * rowSize,
          (frame.height - 1 - y) * rowSize,
          (frame.height - y) * rowSize,
        );
      }
      image.data = data;
    }
    const directory2 = path.join(this.deps.root, "temp", "cocos-mcp", "screenshots");
    fs.mkdirSync(directory2, { recursive: true });
    const file = path.join(directory2, `${crypto.randomUUID()}.png`);
    fs.writeFileSync(file, PNG.sync.write(image));
    if (fs.existsSync(path.join(__dirname, "../.development"))) {
      fs.writeFileSync(file + ".json", JSON.stringify(frame.diagnostics, null, 2));
    }
    const result: Mutation = {
      file,
      width: frame.width,
      height: frame.height,
      mimeType: "image/png",
      mode: frame.mode,
    };
    if (a.includeDiagnostics) {
      const bg = a.background || [32, 34, 39, 255];
      let pixelsDifferentFromBackground = 0;
      for (let i = 0; i < image.data.length; i += 4) {
        if (
          a.transparent
            ? image.data[i + 3] > 0
            : image.data[i] !== bg[0] ||
              image.data[i + 1] !== bg[1] ||
              image.data[i + 2] !== bg[2] ||
              image.data[i + 3] !== (bg[3] ?? 255)
        ) {
          pixelsDifferentFromBackground++;
        }
      }
      result.diagnostics = {
        pixelsDifferentFromBackground,
        meshCount: Array.isArray(frame.diagnostics.models) ? frame.diagnostics.models.length : 0,
        cameraCount: Array.isArray(frame.diagnostics.cameras)
          ? frame.diagnostics.cameras.length
          : 0,
        framing: frame.diagnostics?.framing || null,
        visualCorrectnessVerified: false,
      };
    }
    if (a.image) {
      const max = a.imageSize || 512,
        scale = Math.min(1, max / Math.max(image.width, image.height));
      const small = new PNG({
        width: Math.max(1, Math.round(image.width * scale)),
        height: Math.max(1, Math.round(image.height * scale)),
      });
      for (let y = 0; y < small.height; y++) {
        for (let x = 0; x < small.width; x++) {
          const source =
            (Math.min(image.height - 1, Math.floor(y / scale)) * image.width +
              Math.min(image.width - 1, Math.floor(x / scale))) *
            4;
          image.data.copy(small.data, (y * small.width + x) * 4, source, source + 4);
        }
      }
      result._image = {
        type: "image",
        data: PNG.sync.write(small).toString("base64"),
        mimeType: "image/png",
      };
    }
    const after = await this.deps.scene("query-current-scene");
    check(
      before === after,
      "CAPTURE_CONTEXT_CHANGED",
      "Capture unexpectedly changed editing target",
      { before, after },
    );
    if (a.includeDiagnostics) {
      result.diagnostics = {
        ...result.diagnostics,
        editingTargetPreserved: before === after,
        visualCorrectnessVerified: false,
        mode: result.mode,
        dimensions: [result.width, result.height],
      };
    }
    return result;
  }
}
