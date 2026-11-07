import type { PanelStatus } from "../editor/lifecycle";
import type { ClientInfo } from "../mcp/types";
("use strict");
export function clientPresentation(client: ClientInfo) {
  return {
    label:
      client.name + (client.version ? " · " + client.version : "") + " · " + client.id.slice(0, 8),
    tooltip: "会话 " + client.id + (client.processId ? " · 桥接进程 PID " + client.processId : ""),
    detail:
      (client.state === "connected" ? "已连接 · stdio" : "最近接入 · HTTP") +
      (client.processId ? " · PID " + client.processId : "") +
      " · 心跳 " +
      new Date(client.lastSeen || 0).toLocaleTimeString(),
  };
}
export function view(state: PanelStatus) {
  const phase = state.phase || (state.running ? "running" : "stopped");
  const connected = (state.clients || []).filter((c) => c.state === "connected");
  const recent = (state.clients || []).filter((c) => c.state === "recent");
  return {
    phase,
    label:
      (
        {
          running: "运行中",
          stopped: "已停止",
          starting: "正在启动…",
          stopping: "正在停止…",
          failed: "启动失败",
        } as Record<string, string>
      )[phase] || "状态未知",
    toggle: phase === "running" || phase === "stopping" ? "停止" : "启动",
    busy: phase === "starting" || phase === "stopping",
    connection:
      phase !== "running"
        ? "服务未启动"
        : connected.length
          ? `已连接 ${connected.length} 个会话`
          : recent.length
            ? "检测到 HTTP 客户端访问"
            : "暂无 Agent 连接",
    hint:
      phase !== "running"
        ? "启动服务后，Agent 才能连接此工程。"
        : connected.length
          ? "同名客户端可以有多个独立会话；按会话 ID 区分。"
          : recent.length
            ? "HTTP 为按需请求；最近接入不代表持续在线。"
            : "服务正常运行，正在等待 Agent 接入。",
    clients:
      phase === "running"
        ? [...connected, ...recent].map((client) => ({ ...client, ...clientPresentation(client) }))
        : [],
  };
}
