import * as fs from "node:fs";
import * as path from "node:path";
("use strict");
const packageRoot = fs.realpathSync(path.resolve(__dirname, "../.."));
const index = process.argv.indexOf("--project");
const project = fs.realpathSync(
  index >= 0 ? process.argv[index + 1] : path.resolve(packageRoot, "../.."),
);
// Resolve the bridge from the requested project, not from a different installation
// that happened to supply this configuration generator.
const bridge = path.join(project, "extensions", "cocos-mcp", "dist", "bridge.cjs");
if (!fs.existsSync(bridge)) {
  throw new Error("The requested project has no installed cocos-mcp bridge");
}
const nameIndex = process.argv.indexOf("--name");
const name = nameIndex >= 0 ? process.argv[nameIndex + 1] : "cocos";
if (!name || !/^[A-Za-z0-9_-]+$/.test(name)) {
  throw new Error("MCP name must use letters, digits, underscores or hyphens");
}
const entry = { command: process.execPath, args: [bridge, "--project", project] };
if (process.argv.includes("--codex")) {
  const quote = (value: unknown) => JSON.stringify(value);
  console.log(
    [
      `[mcp_servers.${name}]`,
      `command = ${quote(entry.command)}`,
      `args = [${entry.args.map(quote).join(", ")}]`,
      "startup_timeout_sec = 20",
      "tool_timeout_sec = 90",
    ].join("\n"),
  );
} else {
  console.log(JSON.stringify({ mcpServers: { [name]: entry } }, null, 2));
}
