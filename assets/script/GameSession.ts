import { CountryConfig } from './CountryConfig';
import { Prefab } from 'cc';
import { GameRuntime } from './GameRuntime';

export interface GameSessionData {
    config: CountryConfig;
    countryId: number;
    gameMain: Prefab;
    runtime: GameRuntime;
}

export class GameSession {
    public static current: GameSessionData | null = null;
}
