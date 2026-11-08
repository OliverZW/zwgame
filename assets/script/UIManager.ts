import { director, Director, instantiate, isValid, Node, Prefab } from 'cc';
import { ResourceManager } from './ResourceManager';

export interface GameView {
    readonly prefabPath: string;
    prepare(root: Node): void;
    dispose(): void;
}

export class UIManager {
    private current: { view: GameView; node: Node } | null = null;
    private loading: Node | null = null;
    private disposed: boolean = false;

    public constructor(private readonly canvas: Node, private readonly resources: ResourceManager) {}

    public async showLoading(): Promise<void> {
        if (this.disposed || !this.canvas.isValid) {
            throw new Error('UI manager is disposed');
        }
        if (!this.loading || !this.loading.isValid) {
            const prefab: Prefab = await this.resources.loadPrefab('prefab/common/Loading');
            if (this.disposed || !this.canvas.isValid) {
                throw new Error('UI manager was disposed during loading');
            }
            this.loading = instantiate(prefab);
            this.loading.parent = this.canvas;
        }
        this.loading.active = true;
        this.loading.setSiblingIndex(this.canvas.children.length - 1);
        await new Promise<void>((resolve): void => {
            director.once(Director.EVENT_AFTER_DRAW, (): void => { resolve(); });
        });
    }

    public hideLoading(): void {
        if (this.loading && this.loading.isValid) {
            this.loading.active = false;
        }
    }

    public async open(view: GameView): Promise<void> {
        const prefab: Prefab = await this.resources.loadPrefab(view.prefabPath);
        this.openPrefab(view, prefab);
    }

    public openPrefab(view: GameView, prefab: Prefab): void {
        if (this.disposed || !this.canvas.isValid) {
            throw new Error('UI manager was disposed during loading');
        }
        const node: Node = instantiate(prefab);
        try {
            view.prepare(node);
            if (this.disposed || !this.canvas.isValid) {
                throw new Error('UI manager was disposed during preparation');
            }
            node.parent = this.canvas;
        } catch (error) {
            view.dispose();
            if (isValid(node, true)) { node.destroy(); }
            throw error;
        }
        const previous: { view: GameView; node: Node } | null = this.current;
        this.current = { view, node };
        if (previous) {
            previous.view.dispose();
            if (isValid(previous.node, true)) { previous.node.destroy(); }
        }
    }

    public dispose(): void {
        this.disposed = true;
        if (this.loading && isValid(this.loading, true)) {
            this.loading.destroy();
        }
        this.loading = null;
        if (this.current) {
            this.current.view.dispose();
            if (isValid(this.current.node, true)) { this.current.node.destroy(); }
            this.current = null;
        }
    }
}
