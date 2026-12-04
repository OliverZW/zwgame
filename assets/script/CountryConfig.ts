import { BufferAsset } from 'cc';
import { CityRow, Config, CountryRow } from '../third/config';
import { Personnel, PersonnelMember, PersonnelRole } from './Personnel';
import { ResourceManager } from './ResourceManager';

interface OpeningRosterRow {
    readonly characterId: number;
    readonly scenarioId: number;
    readonly countryId: number;
    readonly role: string;
    readonly seatId: number;
    readonly startCityId: number;
    readonly command: number;
    readonly valor: number;
    readonly strategy: number;
    readonly governance: number;
    readonly commandCap: number;
    readonly valorCap: number;
    readonly strategyCap: number;
    readonly governanceCap: number;
}

interface PersonnelConfigTables {
    readonly ScenarioSelection: { readonly defaultScenarioId: number };
    readonly ScenarioRoster: { readonly rows: ReadonlyArray<OpeningRosterRow> };
    readonly Character: { getByid(id: number): { readonly name: string; readonly description: string } | undefined };
    readonly CourtSeat: { getByid(id: number): { readonly role: string; readonly label: string } | undefined };
}

function hasPersonnelTables(config: Config): config is Config & PersonnelConfigTables {
    return 'ScenarioSelection' in config && 'ScenarioRoster' in config && 'Character' in config && 'CourtSeat' in config;
}

function readRole(role: string): PersonnelRole {
    if (role === 'Minister' || role === 'Commander' || role === 'Envoy' || role === 'Governor' || role === 'Candidate') {
        return role;
    }
    throw new Error(`Unknown personnel role: ${role}`);
}

export class CountryConfig {
    private config: Config | null = null;
    private countries: ReadonlyArray<CountryRow> = [];

    public constructor(private readonly resources: ResourceManager) {}

    public async load(): Promise<void> {
        if (this.config) {
            return;
        }
        const asset: BufferAsset = await this.resources.loadBuffer('config/config');
        const config: Config = Config.load(new Uint8Array(asset.buffer()));
        const countries: ReadonlyArray<CountryRow> = config.Country.rows;
        if (countries.length === 0) {
            throw new Error('No countries in configuration');
        }
        const capitals: Map<number, number> = new Map<number, number>();
        for (const city of config.City.rows) {
            if (!config.Country.getByid(city.countryId)) { throw new Error(`City ${city.id}: unknown country ${city.countryId}`); }
            if (city.isCapital) {
                if (capitals.has(city.countryId)) { throw new Error(`Country ${city.countryId}: multiple capital cities`); }
                capitals.set(city.countryId, city.id);
            }
        }
        for (const country of config.Country.rows) {
            if (!capitals.has(country.id)) { throw new Error(`Country ${country.id}: missing capital city`); }
        }
        this.config = config;
        this.countries = countries;
    }

    public getCountries(): ReadonlyArray<CountryRow> { return this.countries; }

    public getCities(): ReadonlyArray<CityRow> {
        if (!this.config) { throw new Error('Configuration has not been loaded'); }
        return this.config.City.rows;
    }

    public getCountry(id: number): CountryRow | undefined {
        return this.config ? this.config.Country.getByid(id) : undefined;
    }

    public getCity(id: number): CityRow | undefined {
        return this.config?.City.getByid(id);
    }

    public createPersonnel(countryId: number): Personnel {
        const config: Config | null = this.config;
        if (!config) { throw new Error('Configuration has not been loaded'); }
        if (!hasPersonnelTables(config)) { return new Personnel([]); }
        const members: PersonnelMember[] = [];
        const scenarioId: number = config.ScenarioSelection.defaultScenarioId;
        for (const row of config.ScenarioRoster.rows) {
            if (row.scenarioId !== scenarioId || row.countryId !== countryId) { continue; }
            const character: ReturnType<PersonnelConfigTables['Character']['getByid']> = config.Character.getByid(row.characterId);
            if (!character) { throw new Error(`Unknown character ${row.characterId} in opening roster`); }
            const role: PersonnelRole = readRole(row.role);
            const seat: ReturnType<PersonnelConfigTables['CourtSeat']['getByid']> =
                role === 'Minister' ? config.CourtSeat.getByid(row.seatId) : undefined;
            if (role === 'Minister' && !seat) { throw new Error(`Unknown court seat ${row.seatId} for character ${row.characterId}`); }
            members.push({
                id: row.characterId,
                name: character.name,
                description: character.description,
                cityId: row.startCityId,
                role,
                seatRole: seat?.role,
                seatLabel: seat?.label,
                abilities: { command: row.command, valor: row.valor, strategy: row.strategy, governance: row.governance },
                potential: {
                    command: row.commandCap,
                    valor: row.valorCap,
                    strategy: row.strategyCap,
                    governance: row.governanceCap,
                },
            });
        }
        return new Personnel(members);
    }
}
