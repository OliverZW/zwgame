import { _decorator, Camera, Component, director, game, Game, Mat4, MeshRenderer, Node, Prefab, Size, Terrain, Vec3 } from 'cc';
import { CityRow, CountryRow } from '../third/config';
import { GameMainView } from './GameMainView';
import { GameRuntime } from './GameRuntime';
import { GameSession, GameSessionData } from './GameSession';
import { ResourceManager } from './ResourceManager';
import { UIManager } from './UIManager';
import { WorldMapCamera } from './WorldMapCamera';
import { WorldHexGrid } from './WorldHexGrid';

const { ccclass } = _decorator;

@ccclass('GameSceneBootstrap')
export class GameSceneBootstrap extends Component {
    private resources: ResourceManager | null = null;
    private ui: UIManager | null = null;
    private mapCamera: WorldMapCamera | null = null;
    private gameMain: Prefab | null = null;
    private session: GameSessionData | null = null;
    private topBar: Node | null = null;
    private initialCity: Node | null = null;
    private returningToMenu: boolean = false;
    private disposed: boolean = false;
    private mainView: GameMainView | null = null;
    private worldCamera: Camera | null = null;
    private hexGrid: WorldHexGrid | null = null;
    private simulationReady: boolean = false;
    private applicationHidden: boolean = false;
    private skipNextTick: boolean = false;
    private readonly settlePersonnelDay: (runtime: GameRuntime) => void = (runtime: GameRuntime): void => {
        this.session?.personnel.settleArrivals(runtime.elapsedDays);
    };

    protected onLoad(): void {
        const session: GameSessionData | null = GameSession.current;
        if (!session) { console.error('Cannot start game scene without a selected country'); return; }
        this.session = session;
        this.gameMain = session.gameMain;
        try {
            const country: CountryRow | undefined = session.config.getCountry(session.countryId);
            if (!country) { throw new Error(`Unknown country ${session.countryId}`); }
            const scene: Node = this.node.scene;
            const cityRoot: Node | null = scene.getChildByName('WorldCities');
            if (!cityRoot) { throw new Error('Game scene is missing WorldCities'); }
            const nodes: Map<string, Node> = new Map<string, Node>();
            for (const cityNode of cityRoot.children) {
                if (!/^City_[1-9]\d*$/.test(cityNode.name) || nodes.has(cityNode.name)) {
                    throw new Error(`Invalid or duplicate city node: ${cityNode.name}`);
                }
                nodes.set(cityNode.name, cityNode);
            }
            if (nodes.size !== session.config.getCities().length) { throw new Error('Game scene city count does not match configuration'); }
            let initialCityId: number = Infinity;
            for (const city of session.config.getCities()) {
                const cityNode: Node | undefined = nodes.get(`City_${city.id}`);
                if (!cityNode) { throw new Error(`Game scene is missing City_${city.id}`); }
                if (!session.config.getCountry(city.countryId)) { throw new Error(`City ${city.id}: unknown country`); }
                if (city.countryId === session.countryId && city.id < initialCityId) {
                    initialCityId = city.id;
                    this.initialCity = cityNode;
                }
            }
            if (!this.initialCity) { throw new Error('Selected country has no scene city'); }
            const cameraNode: Node | null = scene.getChildByName('Main Camera');
            const camera: Camera | null = cameraNode ? cameraNode.getComponent(Camera) : null;
            if (!camera) { throw new Error('Game scene is missing Main Camera'); }
            this.resources = new ResourceManager();
            this.ui = new UIManager(this.node, this.resources);
            const gridNode: Node | null = scene.getChildByName('WorldHexGrid');
            if (!gridNode) { throw new Error('Game scene is missing WorldHexGrid'); }
            this.hexGrid = new WorldHexGrid(gridNode);
            const view: GameMainView = new GameMainView(country.name, (): void => {
                void this.returnToMenu();
            }, (visible: boolean): void => {
                this.hexGrid?.setVisible(visible);
            }, session.runtime, session.personnel, (id: number): string | undefined => session.config.getCity(id)?.name);
            this.ui.openPrefab(view, session.gameMain);
            this.mainView = view;
            this.worldCamera = camera;
            this.mapCamera = new WorldMapCamera(camera);
            this.mapCamera.setInputBlockers(view.inputBlockers);
            this.topBar = view.topBar;
            game.on(Game.EVENT_HIDE, this.onApplicationHide, this);
            game.on(Game.EVENT_SHOW, this.onApplicationShow, this);
        } catch (error) {
            console.error('Failed to initialize game scene:', error);
        }
    }

    protected start(): void {
        const terrainNode: Node | null = this.node.scene.getChildByName('WorldTerrain');
        const terrain: Terrain | null = terrainNode ? terrainNode.getComponent(Terrain) : null;
        if (this.mapCamera && this.topBar && terrain && this.initialCity) {
            try {
                const highestY: number = this.validateCityGeometry(terrain);
                this.mapCamera.enable(terrain, this.topBar, this.initialCity.worldPosition, highestY);
                this.hexGrid?.initialize(terrain);
                this.simulationReady = true;
            } catch (error) {
                console.error('Invalid scene geography:', error);
            }
        } else if (this.mapCamera) {
            console.error('Cannot enable map controls: WorldTerrain is missing');
        }
    }

    protected update(deltaTime: number): void {
        this.mapCamera?.update();
        if (!this.simulationReady || this.returningToMenu || this.applicationHidden || this.disposed) { return; }
        if (this.skipNextTick) {
            this.skipNextTick = false;
            return;
        }
        this.session?.runtime.update(deltaTime, this.settlePersonnelDay);
        this.mainView?.refreshTimeState();
    }

    protected lateUpdate(): void {
        if (this.worldCamera) { this.mainView?.updateCityNames(this.worldCamera); }
    }

    protected onDestroy(): void {
        this.disposed = true;
        this.simulationReady = false;
        game.off(Game.EVENT_HIDE, this.onApplicationHide, this);
        game.off(Game.EVENT_SHOW, this.onApplicationShow, this);
        this.mapCamera?.dispose();
        this.hexGrid?.dispose();
        this.ui?.dispose();
        this.mainView = null;
        this.worldCamera = null;
        this.resources?.dispose();
        this.gameMain?.decRef();
        this.gameMain = null;
        if (GameSession.current === this.session) { GameSession.current = null; }
        this.session = null;
    }

    private async returnToMenu(): Promise<void> {
        if (this.returningToMenu || this.disposed || !this.ui) { return; }
        this.returningToMenu = true;
        try {
            await this.ui.showLoading();
            if (this.disposed) { return; }
            const started: boolean = director.loadScene('main', (error: Error | null): void => {
                if (error && !this.disposed) {
                    console.error('Failed to return to start menu:', error);
                    this.ui?.hideLoading();
                    this.returningToMenu = false;
                }
            });
            if (!started) { throw new Error('Start scene is unavailable in the current build'); }
        } catch (error) {
            if (!this.disposed) {
                console.error('Failed to return to start menu:', error);
                this.ui.hideLoading();
                this.returningToMenu = false;
            }
        }
    }

    private onApplicationHide(): void { this.applicationHidden = true; }

    private onApplicationShow(): void {
        this.applicationHidden = false;
        this.skipNextTick = true;
    }

    private validateCityGeometry(terrain: Terrain): number {
        const root: Node | null = this.node.scene.getChildByName('WorldCities');
        if (!root) { throw new Error('Game scene is missing WorldCities'); }
        const terrainToWorld: Mat4 = new Mat4();
        Mat4.fromTranslation(terrainToWorld, terrain.node.worldPosition);
        const inverse: Mat4 = new Mat4();
        Mat4.invert(inverse, terrainToWorld);
        const bounds: { node: Node; min: Vec3; max: Vec3 }[] = [];
        let highestY: number = terrain.node.worldPosition.y;
        for (const city of root.children) {
            const min: Vec3 = new Vec3(Infinity, Infinity, Infinity);
            const max: Vec3 = new Vec3(-Infinity, -Infinity, -Infinity);
            const localMin: Vec3 = new Vec3(Infinity, Infinity, Infinity);
            const localMax: Vec3 = new Vec3(-Infinity, -Infinity, -Infinity);
            const point: Vec3 = new Vec3();
            const local: Vec3 = new Vec3();
            for (const renderer of city.getComponentsInChildren(MeshRenderer)) {
                if (!renderer.enabled || !renderer.node.activeInHierarchy) { continue; }
                const meshMin: Vec3 | undefined = renderer.mesh?.struct.minPosition;
                const meshMax: Vec3 | undefined = renderer.mesh?.struct.maxPosition;
                if (!meshMin || !meshMax) { throw new Error(`${city.name}: missing model bounds`); }
                for (let corner: number = 0; corner < 8; corner++) {
                    point.set(corner & 1 ? meshMax.x : meshMin.x, corner & 2 ? meshMax.y : meshMin.y,
                        corner & 4 ? meshMax.z : meshMin.z);
                    Vec3.transformMat4(point, point, renderer.node.worldMatrix);
                    Vec3.min(min, min, point);
                    Vec3.max(max, max, point);
                    Vec3.transformMat4(local, point, inverse);
                    Vec3.min(localMin, localMin, local);
                    Vec3.max(localMax, localMax, local);
                }
            }
            if (!Number.isFinite(min.y)) { throw new Error(`${city.name}: no visible model`); }
            const size: Size = terrain.size;
            if (localMin.x < 0 || localMin.z < 0 || localMax.x > size.width || localMax.z > size.height) {
                throw new Error(`${city.name}: model is outside scene terrain`);
            }
            let lowestGround: number = Infinity;
            let highestGround: number = -Infinity;
            // Include every height-grid vertex under the footprint, plus its exact boundary.
            const columns: number = Math.ceil((localMax.x - localMin.x) / terrain.tileSize) + 1;
            const rows: number = Math.ceil((localMax.z - localMin.z) / terrain.tileSize) + 1;
            for (let z: number = 0; z <= rows; z++) {
                for (let x: number = 0; x <= columns; x++) {
                    const px: number = Math.min(localMax.x, x === 0 ? localMin.x : (Math.floor(localMin.x / terrain.tileSize) + x) * terrain.tileSize);
                    const pz: number = Math.min(localMax.z, z === 0 ? localMin.z : (Math.floor(localMin.z / terrain.tileSize) + z) * terrain.tileSize);
                    const height: number | null = terrain.getHeightAt(px, pz);
                    if (height === null) { throw new Error(`${city.name}: terrain height unavailable`); }
                    local.set(px, height, pz);
                    Vec3.transformMat4(point, local, terrainToWorld);
                    lowestGround = Math.min(lowestGround, point.y);
                    highestGround = Math.max(highestGround, point.y);
                }
            }
            if (highestGround - lowestGround > 0.5 || Math.abs(min.y - highestGround) > 0.25) {
                throw new Error(`${city.name}: model is not grounded on flat terrain`);
            }
            for (const other of bounds) {
                if (min.x < other.max.x && max.x > other.min.x && min.z < other.max.z && max.z > other.min.z) {
                    throw new Error(`${city.name}: model overlaps ${other.node.name}`);
                }
            }
            bounds.push({ node: city, min, max });
            highestY = Math.max(highestY, max.y);
        }
        const cities: ReadonlyArray<CityRow> = this.session ? this.session.config.getCities() : [];
        for (const city of cities) {
            const bound: { node: Node; min: Vec3; max: Vec3 } | undefined = bounds.find(
                (entry: { node: Node; min: Vec3; max: Vec3 }): boolean => entry.node.name === `City_${city.id}`,
            );
            if (!bound) { throw new Error(`Missing validated model bounds for City_${city.id}`); }
            const country: CountryRow | undefined = this.session?.config.getCountry(city.countryId);
            if (!country) { throw new Error(`City ${city.id}: unknown country ${city.countryId}`); }
            const name: string = `${country.name}*${city.name}${city.isCapital ? ' ★' : ''}`;
            this.mainView?.addCityName(city.id, name, new Vec3(
                (bound.min.x + bound.max.x) * 0.5, bound.max.y, (bound.min.z + bound.max.z) * 0.5,
            ));
        }
        return highestY;
    }
}
