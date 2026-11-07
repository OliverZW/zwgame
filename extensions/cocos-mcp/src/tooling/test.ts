import { build } from "esbuild";
import * as path from "node:path";
import { spawnSync } from "node:child_process";

async function main() {
  const root = path.resolve(__dirname, "../..");
  const outfile = path.join(root, "dist", "regression.cjs");
  await build({
    absWorkingDir: root,
    entryPoints: ["tests/regressions.ts"],
    outfile,
    bundle: true,
    platform: "node",
    target: "node20",
    format: "cjs",
    alias: {
      cc: path.join(root, "tests/fixtures/engine.ts"),
      electron: path.join(root, "tests/fixtures/electron.ts"),
    },
    logLevel: "warning",
  });
  const result = spawnSync(process.execPath, [outfile], { stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
