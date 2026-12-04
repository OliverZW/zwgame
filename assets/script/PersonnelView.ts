import { Button, Color, instantiate, Label, Mask, Node, ScrollView, UITransform } from 'cc';
import { ABILITY_LABELS, Ability, Personnel, PersonnelDuty, PersonnelMember } from './Personnel';
import { child, label } from './ViewNodes';

const ABILITIES: ReadonlyArray<Ability> = ['command', 'valor', 'strategy', 'governance'];
const ROW_HEIGHT: number = 38;
const LIST_HEIGHT: number = 304;
const LIST_WIDTH: number = 168;

export class PersonnelView {
    public readonly panel: Node;
    private readonly content: UITransform;
    private readonly details: Label;
    private readonly empty: Label;
    private readonly scroll: ScrollView;
    private displayedRevision: number = -1;
    private selectedId: number | undefined;
    private readonly rows: Map<number, Node> = new Map();

    public constructor(
        template: Node,
        private readonly rowTemplate: Node,
        private readonly personnel: Personnel,
        private readonly cityName: (id: number) => string | undefined,
    ) {
        this.panel = instantiate(template);
        this.panel.name = 'PersonnelPanel';
        this.panel.getComponent(UITransform)?.setContentSize(544, 406);
        this.panel.parent = template.parent;
        this.panel.active = false;
        label(this.panel, 'Title').string = '人物';
        child(this.panel, 'Title').setPosition(-142, 176);
        child(this.panel, 'CloseButton').setPosition(246, 176);

        this.details = label(this.panel, 'Body');
        this.details.node.setPosition(84, -16);
        this.details.node.getComponent(UITransform)?.setContentSize(320, 324);
        this.details.fontSize = 17;
        this.details.lineHeight = 23;
        this.details.verticalAlign = Label.VerticalAlign.TOP;
        this.details.horizontalAlign = Label.HorizontalAlign.LEFT;
        this.details.overflow = Label.Overflow.SHRINK;
        this.details.enableWrapText = true;

        const viewport: Node = new Node('PersonnelList');
        viewport.layer = this.panel.layer;
        viewport.parent = this.panel;
        viewport.setPosition(-172, -9);
        viewport.addComponent(UITransform).setContentSize(LIST_WIDTH, LIST_HEIGHT);
        viewport.addComponent(Mask);
        const content: Node = new Node('Content');
        content.layer = viewport.layer;
        content.parent = viewport;
        content.setPosition(0, LIST_HEIGHT / 2);
        this.content = content.addComponent(UITransform);
        this.content.setAnchorPoint(0.5, 1);
        this.content.setContentSize(LIST_WIDTH, LIST_HEIGHT);
        this.scroll = viewport.addComponent(ScrollView);
        this.scroll.horizontal = false;
        this.scroll.content = content;

        const empty: Node = new Node('Empty');
        empty.layer = this.panel.layer;
        empty.parent = this.panel;
        empty.setPosition(-172, 124);
        empty.addComponent(UITransform).setContentSize(LIST_WIDTH, 32);
        this.empty = empty.addComponent(Label);
        this.empty.string = '暂无可查看人物';
        this.empty.fontSize = 16;
    }

    public refresh(): void {
        if (!this.panel.active || this.displayedRevision === this.personnel.revision) { return; }
        this.displayedRevision = this.personnel.revision;
        const members: ReadonlyArray<PersonnelMember> = this.personnel.getMembers();
        for (const row of this.rows.values()) {
            row.removeFromParent();
            row.destroy();
        }
        this.rows.clear();
        this.empty.node.active = members.length === 0;
        this.content.setContentSize(LIST_WIDTH, Math.max(LIST_HEIGHT, members.length * ROW_HEIGHT));
        for (const [index, member] of members.entries()) {
            const row: Node = instantiate(this.rowTemplate);
            row.name = `Person_${member.id}`;
            row.parent = this.content.node;
            row.setPosition(0, -(index + 0.5) * ROW_HEIGHT);
            row.getComponent(UITransform)?.setContentSize(LIST_WIDTH - 4, ROW_HEIGHT - 4);
            const title: Label = label(row, 'Label');
            title.node.getComponent(UITransform)?.setContentSize(LIST_WIDTH - 12, ROW_HEIGHT - 4);
            title.fontSize = 16;
            title.overflow = Label.Overflow.SHRINK;
            title.string = `${member.name} · ${this.personnel.getRoleLabel(member)}`;
            row.on(Button.EventType.CLICK, (): void => { this.select(member); });
            this.rows.set(member.id, row);
        }
        this.select(members.find((member: PersonnelMember): boolean => member.id === this.selectedId) ?? members[0]);
        this.scroll.scrollToTop(0);
    }

    private select(member: PersonnelMember | undefined): void {
        this.selectedId = member?.id;
        for (const [id, row] of this.rows) {
            label(row, 'Label').color = id === this.selectedId ? new Color(255, 219, 139) : Color.WHITE;
        }
        if (!member) {
            this.details.string = '';
            return;
        }
        const location: string = this.cityName(member.cityId) ?? '—';
        const attributes: string[] = ABILITIES.map((ability: Ability): string =>
            `${ABILITY_LABELS[ability]}  ${member.abilities[ability]} / ${member.potential[ability]}`,
        );
        const duties: ReadonlyArray<PersonnelDuty> = this.personnel.getDuties(member);
        const impact: string = duties.length > 0
            ? duties.map((duty: PersonnelDuty): string => this.formatDuty(member, duty)).join('\n')
            : [
                `地方主官 · ${this.formatDuty(member, this.personnel.getDutiesForRole('Governor')[0])}`,
                `军团主将 · ${this.formatDuty(member, this.personnel.getDutiesForRole('Commander')[0])}`,
            ].join('\n');
        this.details.string = [
            `${member.name} · ${this.personnel.getRoleLabel(member)}`,
            `所在地  ${location}`,
            member.description || '—',
            '',
            '当前能力 / 潜力上限',
            `${attributes[0]}       ${attributes[1]}`,
            `${attributes[2]}       ${attributes[3]}`,
            '',
            duties.length > 0 ? '任职影响' : '任职参考',
            impact,
        ].join('\n');
    }

    private formatDuty(member: PersonnelMember, duty: PersonnelDuty): string {
        return duty.ability
            ? `${ABILITY_LABELS[duty.ability]} ${member.abilities[duty.ability]} · ${duty.description}`
            : duty.description;
    }
}
