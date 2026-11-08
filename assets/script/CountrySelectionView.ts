import { Button, director, Director, instantiate, isValid, Label, Layout, Node, ScrollView, Toggle } from 'cc';
import { CountryRow } from '../third/config';
import { GameView } from './UIManager';
import { button, child, label } from './ViewNodes';

export class CountrySelectionView implements GameView {
    public readonly prefabPath: string = 'prefab/start/CountrySelection';
    private startButton: Node | null = null;
    private countryName: Label | null = null;
    private description: Label | null = null;
    private scrollView: ScrollView | null = null;
    private layout: Layout | null = null;
    private selectedId: number;
    private readonly listeners: Array<{ node: Node; callback: () => void }> = [];
    public constructor(private readonly countries: ReadonlyArray<CountryRow>, private readonly onStart: (id: number) => void) {
        if (countries.length === 0) { throw new Error('No countries'); }
        this.selectedId = countries[0].id;
    }
    public prepare(root: Node): void {
        const list: Node = child(root, 'CountryList');
        const scrollView: ScrollView | null = list.getComponent(ScrollView);
        const content: Node | null = scrollView ? scrollView.content : null;
        const layout: Layout | null = content ? content.getComponent(Layout) : null;
        if (!scrollView || !content || !layout) { throw new Error('CountryList requires ScrollView content and Layout'); }
        this.scrollView = scrollView;
        this.layout = layout;
        const template: Node = child(list, 'CountryItem');
        template.active = false;
        const details: Node = child(root, 'CountryDetails');
        this.countryName = label(details, 'CountryName');
        this.description = label(details, 'Description');
        details.active = true;
        for (let index: number = 0; index < this.countries.length; index++) {
            const country: CountryRow = this.countries[index];
            const slot: Node = instantiate(template);
            slot.name = `Country_${country.id}`;
            slot.parent = content;
            const toggle: Toggle | null = slot.getComponent(Toggle);
            if (!toggle) { throw new Error(`Missing Toggle on ${slot.name}`); }
            label(slot, 'Name').string = country.name;
            toggle.setIsCheckedWithoutNotify(index === 0);
            const callback: () => void = (): void => {
                if (toggle.isChecked) { this.selectCountry(country); }
            };
            slot.on(Toggle.EventType.TOGGLE, callback);
            this.listeners.push({ node: slot, callback });
            slot.active = true;
        }
        // UIManager attaches the prepared root afterward; Layout skips children that are not active in the hierarchy.
        director.once(Director.EVENT_AFTER_UPDATE, this.refreshList, this);
        this.selectCountry(this.countries[0]);
        this.startButton = button(root, 'StartGameButton');
        this.startButton.on(Button.EventType.CLICK, this.confirm, this);
    }
    public dispose(): void {
        director.off(Director.EVENT_AFTER_UPDATE, this.refreshList, this);
        if (this.startButton && isValid(this.startButton, true)) {
            this.startButton.off(Button.EventType.CLICK, this.confirm, this);
        }
        this.startButton = null;
        for (const listener of this.listeners) {
            if (isValid(listener.node, true)) {
                listener.node.off(Toggle.EventType.TOGGLE, listener.callback);
                listener.node.destroy();
            }
        }
        this.listeners.length = 0;
        this.countryName = null;
        this.description = null;
        this.scrollView = null;
        this.layout = null;
    }
    private refreshList(): void {
        if (!this.layout || !isValid(this.layout, true) || !this.scrollView || !isValid(this.scrollView, true)) { return; }
        this.layout.updateLayout(true);
        this.scrollView.scrollToTop(0);
    }
    private selectCountry(country: CountryRow): void {
        this.selectedId = country.id;
        if (this.countryName) { this.countryName.string = country.name; }
        if (this.description) { this.description.string = country.description; }
    }
    private confirm(): void { this.onStart(this.selectedId); }
}

