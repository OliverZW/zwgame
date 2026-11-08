import { Asset, BufferAsset, Prefab, resources } from 'cc';

export class ResourceManager {
    private readonly assets: Map<string, Asset> = new Map<string, Asset>();
    private readonly pending: Map<string, Promise<Asset>> = new Map<string, Promise<Asset>>();
    private disposed: boolean = false;

    public loadPrefab(path: string): Promise<Prefab> {
        return this.load(path, Prefab, 'prefab') as Promise<Prefab>;
    }

    public loadBuffer(path: string): Promise<BufferAsset> {
        return this.load(path, BufferAsset, 'buffer') as Promise<BufferAsset>;
    }

    public dispose(): void {
        this.disposed = true;
        this.assets.forEach((asset: Asset): void => { asset.decRef(); });
        this.assets.clear();
        this.pending.clear();
    }

    private load(path: string, type: typeof Prefab | typeof BufferAsset, kind: string): Promise<Asset> {
        if (this.disposed) {
            return Promise.reject(new Error('Resource manager is disposed'));
        }
        const key: string = `${kind}:${path}`;
        const cached: Asset | undefined = this.assets.get(key);
        if (cached) {
            return Promise.resolve(cached);
        }
        const current: Promise<Asset> | undefined = this.pending.get(key);
        if (current) {
            return current;
        }
        const promise: Promise<Asset> = new Promise<Asset>((resolve, reject): void => {
            resources.load(path, type, (error: Error | null, asset: Asset): void => {
                this.pending.delete(key);
                if (error) {
                    reject(error);
                } else if (this.disposed) {
                    reject(new Error('Resource manager was disposed during loading'));
                } else {
                    asset.addRef();
                    this.assets.set(key, asset);
                    resolve(asset);
                }
            });
        });
        this.pending.set(key, promise);
        return promise;
    }
}
