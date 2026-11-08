import { _decorator, Component } from 'cc';
import { CountryConfig } from './CountryConfig';
import { GameCoordinator } from './GameCoordinator';
import { ResourceManager } from './ResourceManager';
import { UIManager } from './UIManager';

const { ccclass } = _decorator;

@ccclass('GameBootstrap')
export class GameBootstrap extends Component {
    private resources: ResourceManager | null = null;
    private ui: UIManager | null = null;
    private coordinator: GameCoordinator | null = null;

    protected onLoad(): void {
        this.resources = new ResourceManager();
        this.ui = new UIManager(this.node, this.resources);
        this.coordinator = new GameCoordinator(this.ui, new CountryConfig(this.resources), this.resources);
        void this.coordinator.start();
    }

    protected onDestroy(): void {
        this.coordinator?.dispose();
        this.ui?.dispose();
        this.resources?.dispose();
    }
}
