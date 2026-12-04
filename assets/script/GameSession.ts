import { CountryConfig } from './CountryConfig';
import { Prefab } from 'cc';
import { GameRuntime } from './GameRuntime';
import { Personnel } from './Personnel';

export interface GameSessionData {
    config: CountryConfig;
    countryId: number;
    gameMain: Prefab;
    runtime: GameRuntime;
    personnel: Personnel;
}

export class GameSession {
    public static current: GameSessionData | null = null;
}
