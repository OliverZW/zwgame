import { Button, Camera, Color, instantiate, isValid, Label, Node, Toggle, UITransform, Vec3 } from 'cc';
import { GameView } from './UIManager';
import { GameRuntime } from './GameRuntime';
import { Personnel } from './Personnel';
import { PersonnelView } from './PersonnelView';
import { button, child, label } from './ViewNodes';

export class GameMainView implements GameView {
    public readonly prefabPath: string = 'prefab/game/GameMain';
    public readonly inputBlockers: Node[] = [];
    public topBar: Node | null = null;
    private readonly listeners: Array<{ node: Node; event: string; callback: () => void }> = [];
    private readonly panels: Node[] = [];
    private affairsPanel: Node | null = null;
    private affairsTitle: Label | null = null;
    private affairsBody: Label | null = null;
    private personnelView: PersonnelView | null = null;
    private personnelButton: Node | null = null;
    private trackerBody: Node | null = null;
    private trackerCaption: Label | null = null;
    private timeState: Label | null = null;
    private pauseCaption: Label | null = null;
    private dateCaption: Label | null = null;
    private displayedDay: number = -1;
    private displayedSpeed: number = -1;
    private displayedPaused: boolean | null = null;
    private cityNameLayer: UITransform | null = null;
    private cityNameTemplate: Node | null = null;
    private readonly cityNames: Array<{ node: Node; position: Vec3 }> = [];
    private readonly screenPosition: Vec3 = new Vec3();
    private readonly labelPosition: Vec3 = new Vec3();

    public constructor(
        private readonly countryName: string,
        private readonly onExit: () => void,
        private readonly onHexGridChange: (visible: boolean) => void,
        private readonly runtime: GameRuntime,
        private readonly personnel: Personnel,
        private readonly cityName: (id: number) => string | undefined,
    ) {}

    public prepare(root: Node): void {
        const names: Node = child(root, 'CityNames');
        this.cityNameLayer = names.getComponent(UITransform);
        this.cityNameTemplate = child(names, 'CityNameTemplate');
        this.cityNameTemplate.active = false;
        const debugPanel: Node = child(root, 'DebugPanel');
        debugPanel.active = false;
        this.bind(root, 'DebugHeader', (): void => { debugPanel.active = !debugPanel.active; });
        const gridToggle: Node = button(debugPanel, 'HexGridToggle');
        this.listen(gridToggle, Toggle.EventType.TOGGLE, (): void => {
            this.onHexGridChange(gridToggle.getComponent(Toggle)?.isChecked === true);
        });
        this.topBar = child(root, 'TopBar');
        const countryButton: Node = child(this.topBar, 'CountryButton');
        label(countryButton, 'CountryLabel').string = this.countryName;
        this.bind(this.topBar, 'ExitButton', this.onExit);
        const time: Node = child(this.topBar, 'TimeControls');
        this.dateCaption = label(time, 'GameTimeLabel');
        this.timeState = label(time, 'StateLabel');
        this.pauseCaption = label(child(time, 'PauseButton'), 'Label');
        this.bind(time, 'PauseButton', (): void => {
            this.runtime.setPaused(!this.runtime.paused);
            this.refreshTimeState();
        });
        const speeds: Node = child(time, 'SpeedGroup');
        for (let speed: number = 1; speed <= 3; speed++) {
            const node: Node = button(speeds, `Speed${speed}x`);
            this.listen(node, Toggle.EventType.TOGGLE, (): void => {
                if (node.getComponent(Toggle)?.isChecked !== true) { return; }
                this.runtime.setSpeed(speed);
                this.runtime.setPaused(false);
                this.refreshTimeState();
            });
        }
        this.refreshTimeState();
        const ranking: Node = child(root, 'RankingPanel');
        const city: Node = child(root, 'CityPanel');
        this.affairsPanel = child(root, 'AffairsPanel');
        this.affairsTitle = label(this.affairsPanel, 'Title');
        this.affairsBody = label(this.affairsPanel, 'Body');
        const sidebar: Node = child(root, 'SideBar');
        const personButton: Node = this.addPersonnelButton(sidebar);
        this.personnelButton = personButton;
        const personnelView: PersonnelView = new PersonnelView(this.affairsPanel, personButton, this.personnel, this.cityName);
        this.personnelView = personnelView;
        this.panels.push(ranking, this.affairsPanel, city, personnelView.panel);
        this.closePanels();
        this.bind(this.topBar, 'CountryButton', (): void => { this.togglePanel(ranking); });
        for (const panel of this.panels) {
            this.bind(panel, 'CloseButton', (): void => {
                panel.active = false;
                this.refreshPersonnelButton();
            });
        }

        this.bind(sidebar, 'PersonnelButton', (): void => {
            this.togglePanel(personnelView.panel);
            personnelView.refresh();
        });
        this.bind(sidebar, 'InternalButton', (): void => { this.showAffairs('内政', '政务　—\n\n政策　—\n\n国家事务　—'); });
        this.bind(sidebar, 'CitiesButton', (): void => { this.togglePanel(city); });
        this.bind(sidebar, 'MilitaryButton', (): void => { this.showAffairs('军事', '军队　—\n\n征募　—\n\n驻防　—'); });
        this.bind(sidebar, 'DiplomacyButton', (): void => { this.showAffairs('外交', '国家关系　—\n\n外交行动　—\n\n使者　—'); });
        this.bind(sidebar, 'FinanceButton', (): void => { this.showAffairs('财政', '国库　—\n\n收支　—\n\n税赋　—'); });

        const tracker: Node = child(root, 'TrackerHeader');
        this.trackerBody = child(root, 'TrackerBody');
        this.trackerCaption = label(tracker, 'Label');
        this.collapseTracker();
        this.bind(root, 'TrackerHeader', (): void => {
            if (!this.trackerBody || !this.trackerCaption) { return; }
            this.trackerBody.active = !this.trackerBody.active;
            this.trackerCaption.string = this.trackerBody.active ? '事务追踪 ▾' : '事务追踪 ▸';
        });

        for (const name of ['TopBar', 'SideBar', 'TrackerHeader', 'TrackerBody', 'MapModes', 'RankingPanel', 'AffairsPanel', 'CityPanel', 'DebugHeader', 'DebugPanel']) {
            this.inputBlockers.push(child(root, name));
        }
        this.inputBlockers.push(personnelView.panel);
    }

    public dispose(): void {
        for (const listener of this.listeners) {
            if (isValid(listener.node, true)) {
                listener.node.off(listener.event, listener.callback);
            }
        }
        this.listeners.length = 0;
        this.panels.length = 0;
        this.inputBlockers.length = 0;
        this.topBar = null;
        this.affairsPanel = null;
        this.affairsTitle = null;
        this.affairsBody = null;
        this.personnelView = null;
        this.personnelButton = null;
        this.trackerBody = null;
        this.trackerCaption = null;
        this.timeState = null;
        this.pauseCaption = null;
        this.dateCaption = null;
        this.cityNames.length = 0;
        this.cityNameLayer = null;
        this.cityNameTemplate = null;
    }

    public addCityName(id: number, name: string, position: Vec3): void {
        if (!this.cityNameLayer || !this.cityNameTemplate) { return; }
        const node: Node = instantiate(this.cityNameTemplate);
        const caption: Label | null = node.getComponent(Label);
        if (!caption) { node.destroy(); throw new Error('CityNameTemplate is missing Label'); }
        node.name = `CityName_${id}`;
        caption.string = name;
        node.parent = this.cityNameLayer.node;
        this.cityNames.push({ node, position });
    }

    public updateCityNames(camera: Camera): void {
        const layer: UITransform | null = this.cityNameLayer;
        if (!layer || !layer.node.activeInHierarchy || !camera.enabledInHierarchy) { return; }
        // Refresh the projection after map input, before projecting this frame's labels.
        camera.camera.update();
        const left: number = -layer.width * layer.anchorX;
        const bottom: number = -layer.height * layer.anchorY;
        for (const city of this.cityNames) {
            camera.worldToScreen(city.position, this.screenPosition);
            camera.convertToUINode(city.position, layer.node, this.labelPosition);
            const visible: boolean = Number.isFinite(this.labelPosition.x) && Number.isFinite(this.labelPosition.y) &&
                this.screenPosition.z >= 0 && this.screenPosition.z <= 1 &&
                this.labelPosition.x >= left && this.labelPosition.x <= left + layer.width &&
                this.labelPosition.y >= bottom && this.labelPosition.y <= bottom + layer.height;
            city.node.active = visible;
            if (visible) { city.node.setPosition(this.labelPosition.x, this.labelPosition.y + 6, 0); }
        }
    }

    private bind(parent: Node, name: string, callback: () => void): void {
        const node: Node = button(parent, name);
        this.listen(node, Button.EventType.CLICK, callback);
    }

    private listen(node: Node, event: string, callback: () => void): void {
        node.on(event, callback);
        this.listeners.push({ node, event, callback });
    }

    public refreshTimeState(): void {
        if (this.displayedDay !== this.runtime.elapsedDays) {
            this.displayedDay = this.runtime.elapsedDays;
            if (this.dateCaption) { this.dateCaption.string = `${this.runtime.year}年${this.runtime.month}月${this.runtime.day}日`; }
        }
        this.personnelView?.refresh();
        if (this.displayedPaused === this.runtime.paused && this.displayedSpeed === this.runtime.speed) { return; }
        this.displayedPaused = this.runtime.paused;
        this.displayedSpeed = this.runtime.speed;
        if (this.timeState) { this.timeState.string = this.runtime.paused ? '已暂停' : `运行中 · ${this.runtime.speed}×`; }
        if (this.pauseCaption) { this.pauseCaption.string = this.runtime.paused ? '继续 ▶' : '暂停 ‖'; }
    }

    private closePanels(): void {
        for (const panel of this.panels) { panel.active = false; }
        this.refreshPersonnelButton();
    }

    private togglePanel(panel: Node): void {
        const show: boolean = !panel.active;
        this.closePanels();
        panel.active = show;
        this.refreshPersonnelButton();
        if (show) { this.collapseTracker(); }
    }

    private showAffairs(title: string, body: string): void {
        if (!this.affairsPanel || !this.affairsTitle || !this.affairsBody) { return; }
        const show: boolean = !this.affairsPanel.active || this.affairsTitle.string !== title;
        this.closePanels();
        this.affairsTitle.string = title;
        this.affairsBody.string = body;
        this.affairsPanel.active = show;
        if (show) { this.collapseTracker(); }
    }

    private collapseTracker(): void {
        if (this.trackerBody) { this.trackerBody.active = false; }
        if (this.trackerCaption) { this.trackerCaption.string = '事务追踪 ▸'; }
    }

    private addPersonnelButton(sidebar: Node): Node {
        const template: Node = child(sidebar, 'CitiesButton');
        const next: Node = child(sidebar, 'MilitaryButton');
        const gap: number = template.position.y - next.position.y;
        const position: number = next.position.y;
        const transform: UITransform | null = sidebar.getComponent(UITransform);
        transform?.setContentSize(transform.width, transform.height + gap);
        for (const node of sidebar.children) {
            node.setPosition(node.position.x, node.position.y + (node.position.y > position ? gap : -gap) / 2, node.position.z);
        }
        const entry: Node = instantiate(template);
        entry.name = 'PersonnelButton';
        entry.parent = sidebar;
        entry.setSiblingIndex(next.getSiblingIndex());
        entry.setPosition(template.position.x, position + gap / 2, template.position.z);
        label(entry, 'Label').string = '人物';
        return entry;
    }

    private refreshPersonnelButton(): void {
        if (this.personnelButton) {
            label(this.personnelButton, 'Label').color = this.personnelView?.panel.active
                ? new Color(255, 219, 139)
                : Color.WHITE;
        }
    }
}
