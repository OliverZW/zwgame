export class BrowserWindow {
  static latest: BrowserWindow;
  destroyed = false;
  url = "";
  webContents = {
    executeJavaScript: async (source: string) => (0, eval)(source),
    setWindowOpenHandler() {},
    on() {},
    getURL: () => this.url,
  };
  constructor(public options: Record<string, unknown>) {
    BrowserWindow.latest = this;
  }
  async loadURL(url: string) {
    this.url = url;
  }
  isDestroyed() {
    return this.destroyed;
  }
  destroy() {
    this.destroyed = true;
  }
  on() {}
}
