import type { PanelStatus } from "../editor/lifecycle";
import { caught } from "../shared/errors";
import panelStyle from "./panel.css";
import panelTemplate from "./panel.html";
import { view } from "./state";
export = Editor.Panel.define({
  template: panelTemplate,
  style: panelStyle,
  $: Object.fromEntries(
    [
      "led",
      "label",
      "toggle",
      "connection",
      "hint",
      "clients",
      "error",
      "stdio",
      "http",
      "output",
      "node",
      "runtime",
      "runtime-mode",
      "node-version",
      "creator-version",
      "toggle-label",
      "client-count",
      "agent-summary",
      "empty-icon",
      "connect-help",
      "save",
      "project",
      "url",
      "copied",
    ].map((id) => [id, "#" + id]),
  ),
  methods: {
    async refreshStatus() {
      if (this._polling || this._disposed) {
        return;
      }
      this._polling = true;
      try {
        const s = (await Editor.Message.request("cocos-mcp", "status")) as PanelStatus;
        if (this._disposed) {
          return;
        }
        this._status = s;
        const v = view(s);
        this.$.label.textContent = v.label;
        this.$.led.dataset.phase = v.phase;
        this.$["toggle-label"].textContent = v.busy ? v.label : v.toggle;
        this.$.toggle.setAttribute("aria-label", v.busy ? v.label : v.toggle + " MCP 服务");
        this.$.toggle.disabled = !!this._pending || v.busy;
        this.$.toggle.dataset.running = String(s.running);
        this.$.connection.textContent = v.connection;
        this.$.hint.textContent = v.hint;
        const connected = v.clients.filter((c) => c.state === "connected").length;
        this.$["client-count"].textContent = connected
          ? connected + " 个会话"
          : v.clients.length
            ? "最近访问"
            : "等待接入";
        this.$["client-count"].dataset.connected = String(connected > 0);
        this.$["agent-summary"].dataset.populated = String(v.clients.length > 0);
        this.$["empty-icon"].hidden = v.clients.length > 0;
        this.$["connect-help"].hidden = v.clients.length > 0 || !s.running;
        this.$.clients.replaceChildren();
        for (const c of v.clients) {
          const row = document.createElement("li"),
            name = document.createElement("span"),
            detail = document.createElement("span");
          const avatar = document.createElement("span");
          avatar.className = "client-avatar";
          avatar.textContent = c.name.slice(0, 2).toUpperCase();
          name.className = "client-name";
          detail.className = "client-detail";
          name.textContent = c.label;
          row.title = c.tooltip;
          detail.textContent = c.detail;
          row.append(avatar, name, detail);
          this.$.clients.append(row);
        }
        this.$.error.textContent = s.error || "";
        this.$.error.hidden = !s.error;
        this.$.project.textContent = s.project;
        this.$.url.textContent = s.url || "服务启动后显示";
        this.$.http.disabled = !s.running;
        this.$.runtime.textContent = s.resolvedNodePath || "启动服务后自动检测";
        this.$["node-version"].textContent = s.nodeVersion ? "v" + s.nodeVersion : "";
        this.$["runtime-mode"].textContent = s.resolvedNodePath
          ? s.running
            ? s.nodePath === "(auto)"
              ? "自动发现"
              : "手动配置"
            : "上次使用 · 当前已停止"
          : "";
        this.$["creator-version"].textContent = "Creator " + (s.version || "");
        this.$.project.title = s.project;
        this.$.runtime.title = s.resolvedNodePath || "";
        if (!this._loadedNode) {
          this.$.node.value = s.nodePath === "(auto)" ? "" : s.nodePath;
          this._loadedNode = true;
        }
      } catch (errorValue) {
        const error = caught(errorValue);
        this.$.label.textContent = "无法读取服务状态";
        this.$.error.textContent = error.message;
        this.$.error.hidden = false;
        this.$.toggle.disabled = true;
      } finally {
        this._polling = false;
      }
    },
    async control(method: string, value?: unknown) {
      if (this._pending) {
        return;
      }
      this._pending = true;
      this.$.toggle.disabled = true;
      this.$.save.disabled = true;
      try {
        await Editor.Message.request("cocos-mcp", method, value);
      } catch (errorValue) {
        const error = caught(errorValue);
        this.$.error.textContent = error.message;
        this.$.error.hidden = false;
      } finally {
        this._pending = false;
        this.$.save.disabled = false;
        await this.refreshStatus();
      }
    },
  },
  ready() {
    this._disposed = false;
    this.$.toggle.onclick = () => this.control(this._status?.running ? "stop" : "start");
    this.$.save.onclick = () => this.control("configure", { nodePath: this.$.node.value.trim() });
    for (const kind of ["stdio", "http"]) {
      this.$[kind].onclick = async () => {
        try {
          const value = await Editor.Message.request("cocos-mcp", "client-config", kind);
          const text = JSON.stringify(value, null, 2);
          this.$.output.value = text;
          this.$.output.hidden = false;
          Editor.Clipboard.write("text", text);
          this.$.copied.textContent = "已复制";
        } catch (errorValue) {
          const error = caught(errorValue);
          this.$.copied.textContent = "复制失败：" + error.message;
        }
      };
    }
    this.refreshStatus();
    this._timer = setInterval(() => this.refreshStatus(), 1e3);
  },
  close() {
    this._disposed = true;
    clearInterval(this._timer);
  },
});
