import { director, Prefab } from 'cc';
import { CountryRow } from '../third/config';
import { CountryConfig } from './CountryConfig';
import { CountrySelectionView } from './CountrySelectionView';
import { GameSession } from './GameSession';
import { GameRuntime } from './GameRuntime';
import { StartMenuView } from './StartMenuView';
import { UIManager } from './UIManager';
import { ResourceManager } from './ResourceManager';

export class GameCoordinator {
    private busy: boolean = false;
    private disposed: boolean = false;

    public constructor(private readonly ui: UIManager, private readonly config: CountryConfig, private readonly assets: ResourceManager) {}

    public async start(): Promise<void> {
        try {
            await this.ui.open(new StartMenuView((): void => { void this.openCountrySelection(); }));
        } catch (error) {
            if (!this.disposed) { console.error('Failed to open start menu:', error); }
        }
    }

    public dispose(): void { this.disposed = true; }

    private async openCountrySelection(): Promise<void> {
        if (this.busy || this.disposed) { return; }
        this.busy = true;
        try {
            await this.ui.showLoading();
            if (this.disposed) { return; }
            await this.config.load();
            if (this.disposed) { return; }
            await this.ui.open(new CountrySelectionView(this.config.getCountries(), (id: number): void => {
                void this.openGame(id);
            }));
        } catch (error) {
            if (!this.disposed) { console.error('Failed to open country selection:', error); }
        } finally {
            this.ui.hideLoading();
            this.busy = false;
        }
    }

    private async openGame(id: number): Promise<void> {
        if (this.busy || this.disposed) { return; }
        this.busy = true;
        let switching: boolean = false;
        let retained: Prefab | null = null;
        try {
            const country: CountryRow | undefined = this.config.getCountry(id);
            if (!country) { throw new Error(`Invalid country: ${id}`); }
            await this.ui.showLoading();
            if (this.disposed) { return; }
            const prefab: Prefab = await this.assets.loadPrefab('prefab/game/GameMain');
            if (this.disposed) { return; }
            await new Promise<void>((resolve, reject): void => {
                director.preloadScene('game', (error: Error | null): void => {
                    if (error) { reject(error); } else { resolve(); }
                });
            });
            if (this.disposed) { return; }
            prefab.addRef();
            retained = prefab;
            GameSession.current = {
                config: this.config,
                countryId: id,
                gameMain: prefab,
                runtime: new GameRuntime(),
                personnel: this.config.createPersonnel(id),
            };
            const started: boolean = director.loadScene('game', (error: Error | null): void => {
                if (!error) { return; }
                if (GameSession.current && GameSession.current.gameMain === prefab) { GameSession.current = null; }
                prefab.decRef();
                if (!this.disposed) {
                    console.error('Failed to launch game scene:', error);
                    this.ui.hideLoading();
                    this.busy = false;
                }
            });
            if (!started) { throw new Error('Game scene is unavailable in the current build'); }
            switching = true;
        } catch (error) {
            GameSession.current = null;
            if (retained) { retained.decRef(); }
            if (!this.disposed) { console.error('Failed to load game scene:', error); }
        } finally {
            if (!switching) { this.ui.hideLoading(); this.busy = false; }
        }
    }
}
