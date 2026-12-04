export type Ability = 'command' | 'valor' | 'strategy' | 'governance';
export type Abilities = Readonly<Record<Ability, number>>;
export type PersonnelRole = 'Minister' | 'Commander' | 'Envoy' | 'Governor' | 'Candidate';

export interface PersonnelMember {
    readonly id: number;
    readonly name: string;
    readonly description: string;
    readonly cityId: number;
    readonly role: PersonnelRole;
    readonly seatRole?: string;
    readonly seatLabel?: string;
    readonly abilities: Abilities;
    readonly potential: Abilities;
}

export interface PersonnelDuty {
    readonly ability?: Ability;
    readonly description: string;
}

export const ABILITY_LABELS: Readonly<Record<Ability, string>> = {
    command: '统帅',
    valor: '勇武',
    strategy: '智谋',
    governance: '政务',
};

const ROLE_LABELS: Readonly<Record<PersonnelRole, string>> = {
    Minister: '大臣',
    Commander: '军团主将',
    Envoy: '使者',
    Governor: '地方主官',
    Candidate: '在野',
};

const GOVERNANCE_DUTIES: ReadonlyArray<PersonnelDuty> = [
    { ability: 'governance', description: '救济发放和治理进度' },
    { ability: 'command', description: '组织授权内的治安行动' },
];
const COMMANDER_DUTIES: ReadonlyArray<PersonnelDuty> = [
    { ability: 'command', description: '军团指挥和交战损耗' },
];
const ENVOY_DUTIES: ReadonlyArray<PersonnelDuty> = [{ description: '执行获批的固定外交条款' }];
const MINISTER_DUTIES: ReadonlyMap<string, PersonnelDuty> = new Map([
    ['Personnel', { ability: 'governance', description: '举荐人选和判断是否适任' }],
    ['Finance', { ability: 'governance', description: '判断出粮后的口粮与财政负担' }],
    ['Diplomacy', { ability: 'strategy', description: '判断外交条款与履约风险' }],
    ['Military', { ability: 'command', description: '判断留守兵力与出征安排' }],
    ['Justice', { ability: 'strategy', description: '判断奏报和调查证据' }],
    ['Works', { ability: 'governance', description: '判断工程成本、工期和进度' }],
]);

interface GovernorArrival {
    readonly cityId: number;
    readonly memberId: number;
    readonly day: number;
}

export class Personnel {
    private readonly roster: Map<number, PersonnelMember> = new Map();
    private readonly governors: Map<number, number> = new Map();
    private readonly actingGovernors: Map<number, number> = new Map();
    private readonly arrivals: Map<number, GovernorArrival> = new Map();
    private rosterRevision: number = 0;

    public constructor(members: ReadonlyArray<PersonnelMember>) {
        for (const member of members) {
            if (this.roster.has(member.id)) {
                throw new Error(`Duplicate person ${member.id}`);
            }
            if (member.role === 'Governor') {
                if (this.governors.has(member.cityId)) {
                    throw new Error(`City ${member.cityId}: multiple governors`);
                }
                this.governors.set(member.cityId, member.id);
            }
            this.roster.set(member.id, member);
        }
    }

    public get revision(): number { return this.rosterRevision; }

    public getMembers(): ReadonlyArray<PersonnelMember> { return Array.from(this.roster.values()); }

    public getGovernor(cityId: number): PersonnelMember | undefined {
        const id: number | undefined = this.governors.get(cityId) ?? this.actingGovernors.get(cityId);
        return id === undefined ? undefined : this.roster.get(id);
    }

    public getRoleLabel(member: PersonnelMember): string {
        for (const arrival of this.arrivals.values()) {
            if (arrival.memberId === member.id) {
                return '地方主官（赴任中）';
            }
        }
        if (this.actingGovernors.get(member.cityId) === member.id) {
            return '代理地方主官';
        }
        return member.seatLabel || ROLE_LABELS[member.role];
    }

    public getDuties(member: PersonnelMember): ReadonlyArray<PersonnelDuty> {
        if (member.role === 'Minister') {
            const duty: PersonnelDuty | undefined = member.seatRole ? MINISTER_DUTIES.get(member.seatRole) : undefined;
            return duty ? [duty] : [];
        }
        if (member.role === 'Governor' || this.actingGovernors.get(member.cityId) === member.id) { return GOVERNANCE_DUTIES; }
        if (member.role === 'Commander') { return COMMANDER_DUTIES; }
        if (member.role === 'Envoy') { return ENVOY_DUTIES; }
        return [];
    }

    public getDutiesForRole(role: 'Governor' | 'Commander' | 'Envoy'): ReadonlyArray<PersonnelDuty> {
        if (role === 'Governor') { return GOVERNANCE_DUTIES; }
        if (role === 'Commander') { return COMMANDER_DUTIES; }
        return ENVOY_DUTIES;
    }

    // The caller has already verified the authorization for the replacement and, if applicable, the acting officer.
    public beginGovernorAppointment(
        cityId: number, candidateId: number, accepted: boolean, arrivalDay: number, actingId?: number,
    ): void {
        const candidate: PersonnelMember | undefined = this.roster.get(candidateId);
        if (this.arrivals.has(cityId) || candidate?.role !== 'Candidate') {
            throw new Error('The city or the candidate is unavailable for appointment');
        }
        if (accepted && (!Number.isSafeInteger(arrivalDay) || arrivalDay < 0)) {
            throw new Error('Invalid arrival day');
        }
        for (const arrival of this.arrivals.values()) {
            if (arrival.memberId === candidateId || arrival.memberId === actingId) {
                throw new Error('An officer is already travelling to another appointment');
            }
        }
        if (this.actingGovernors.get(candidate.cityId) === candidateId && (candidate.cityId !== cityId || actingId === undefined)) {
            throw new Error('The acting governor must hand over before taking another appointment');
        }
        const acting: PersonnelMember | undefined = actingId === undefined ? undefined : this.roster.get(actingId);
        if (actingId !== undefined && (acting?.cityId !== cityId || actingId === candidateId)) {
            throw new Error('Invalid acting governor');
        }
        const incumbent: number | undefined = this.governors.get(cityId);
        if (actingId !== undefined && actingId === incumbent) {
            throw new Error('The removed governor cannot continue as the acting governor');
        }
        if (incumbent !== undefined) {
            const previous: PersonnelMember | undefined = this.roster.get(incumbent);
            if (previous) { this.roster.set(incumbent, { ...previous, role: 'Candidate' }); }
            this.governors.delete(cityId);
        }
        if (actingId !== undefined) {
            this.actingGovernors.set(cityId, actingId);
        }
        if (accepted) {
            this.arrivals.set(cityId, { cityId, memberId: candidateId, day: arrivalDay });
        }
        this.rosterRevision++;
    }

    public settleArrivals(day: number): void {
        for (const arrival of this.arrivals.values()) {
            if (arrival.day > day) { continue; }
            const member: PersonnelMember | undefined = this.roster.get(arrival.memberId);
            if (member) {
                this.roster.set(member.id, { ...member, role: 'Governor', cityId: arrival.cityId });
                this.governors.set(arrival.cityId, member.id);
                this.actingGovernors.delete(arrival.cityId);
                this.rosterRevision++;
            }
            this.arrivals.delete(arrival.cityId);
        }
    }
}
