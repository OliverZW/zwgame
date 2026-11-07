import { build } from "esbuild";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
const root = path.resolve(__dirname, "../..");
const outputDirectory = path.join(root, "dist");
const entries = {
  "main.js": "src/editor/lifecycle.ts",
  "server.cjs": "src/mcp/server.ts",
  "bridge.cjs": "src/mcp/stdio-bridge.ts",
  "scene.js": "src/scene/entry.ts",
  "panel.js": "src/panel/entry.ts",
  "cli/client-config.cjs": "src/cli/client-config.ts",
} as const;
interface PackageMetadata {
  name: string;
  version: string;
  license?: string;
}
function dependencyNotices(): string {
  const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8")) as {
    packages: Record<
      string,
      {
        dev?: boolean;
      }
    >;
  };
  const sections: string[] = [];
  for (const [directory, entry] of Object.entries(lock.packages).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    if (!directory.startsWith("node_modules/") || entry.dev) {
      continue;
    }
    const location = path.resolve(root, directory);
    if (!location.startsWith(path.join(root, "node_modules") + path.sep)) {
      throw new Error("Dependency path escaped node_modules");
    }
    const metadata = JSON.parse(
      fs.readFileSync(path.join(location, "package.json"), "utf8"),
    ) as PackageMetadata;
    const license = fs
      .readdirSync(location)
      .find((name) => /^licen[cs]e(?:\.(?:md|txt))?$/i.test(name));
    const licenseText = license
      ? fs.readFileSync(path.join(location, license), "utf8")
      : `License identifier: ${metadata.license || "See upstream package"}`;
    sections.push(
      `### ${metadata.name} ${metadata.version}\n\n\`\`\`\`text\n${licenseText.trim()}\n\`\`\`\``,
    );
  }
  return sections.join("\n\n");
}
async function compile(): Promise<void> {
  const outputs: Array<{
    file: string;
    contents: Uint8Array;
  }> = [];
  for (const [destination, entry] of Object.entries(entries)) {
    const result = await build({
      absWorkingDir: root,
      entryPoints: [entry],
      outfile: path.join("dist", destination),
      bundle: true,
      write: false,
      metafile: true,
      platform: "node",
      target: "node20",
      format: "cjs",
      external: ["cc", "electron"],
      loader: { ".html": "text", ".css": "text" },
      legalComments: "eof",
      charset: "utf8",
      logLevel: "warning",
    });
    for (const item of Object.values(result.metafile.outputs)) {
      if (destination !== "scene.js" && item.imports.some((value) => value.path === "cc")) {
        throw new Error(`Scene-only cc import leaked into ${destination}`);
      }
    }
    for (const item of result.outputFiles) {
      outputs.push({ file: destination, contents: item.contents });
    }
  }
  const readmeFile = path.join(root, "README.md");
  const readme = fs.readFileSync(readmeFile, "utf8");
  const licenseSection =
    /<!-- THIRD_PARTY_NOTICES:START -->[\s\S]*?<!-- THIRD_PARTY_NOTICES:END -->/;
  if (!licenseSection.test(readme)) {
    throw new Error("README is missing the third-party license section");
  }
  const updatedReadme = readme.replace(
    licenseSection,
    "<!-- THIRD_PARTY_NOTICES:START -->\n" +
      "<details>\n<summary>第三方运行依赖许可证（构建时更新）</summary>\n\n" +
      dependencyNotices() +
      "\n\n</details>\n<!-- THIRD_PARTY_NOTICES:END -->",
  );
  fs.mkdirSync(outputDirectory, { recursive: true });
  const stagingName = ".staging-" + crypto.randomUUID();
  const staging = path.join(outputDirectory, stagingName);
  try {
    for (const output of outputs) {
      const destination = path.resolve(staging, output.file);
      if (!destination.startsWith(staging + path.sep)) {
        throw new Error("Build output escaped staging");
      }
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, output.contents);
    }
    // All entries have compiled before replacing the previous generated artifacts.
    for (const name of fs.readdirSync(outputDirectory)) {
      if (name === stagingName) {
        continue;
      }
      const target = path.resolve(outputDirectory, name);
      if (!target.startsWith(outputDirectory + path.sep)) {
        throw new Error("Cleanup target escaped dist");
      }
      fs.rmSync(target, { recursive: true, force: true });
    }
    for (const name of fs.readdirSync(staging)) {
      fs.renameSync(path.join(staging, name), path.join(outputDirectory, name));
    }
    fs.writeFileSync(readmeFile, updatedReadme);
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
  console.log(
    `Compiled ${outputs.length} runtime entries from TypeScript. No editor code was executed.`,
  );
}
compile().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
