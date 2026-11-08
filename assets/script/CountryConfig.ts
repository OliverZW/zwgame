import { BufferAsset } from 'cc';
import { CityRow, Config, CountryRow } from '../third/config';
import { ResourceManager } from './ResourceManager';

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
}
