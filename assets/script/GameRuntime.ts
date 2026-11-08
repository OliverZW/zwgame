export class GameRuntime {
    private static readonly SECONDS_PER_DAY: number = 5;
    private static readonly MONTH_DAYS: ReadonlyArray<number> = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

    private currentYear: number = 1;
    private currentMonth: number = 1;
    private currentDay: number = 1;
    private completedDays: number = 0;
    private daySeconds: number = 0;
    private currentSpeed: number = 1;
    private isPaused: boolean = false;

    public get year(): number { return this.currentYear; }
    public get month(): number { return this.currentMonth; }
    public get day(): number { return this.currentDay; }
    public get elapsedDays(): number { return this.completedDays; }
    public get speed(): number { return this.currentSpeed; }
    public get paused(): boolean { return this.isPaused; }

    public setPaused(paused: boolean): void { this.isPaused = paused; }

    public setSpeed(speed: number): void {
        if (speed !== 1 && speed !== 2 && speed !== 3) {
            throw new Error(`Unsupported game speed: ${speed}`);
        }
        this.currentSpeed = speed;
    }

    public update(deltaTime: number, onDay?: (runtime: GameRuntime) => void): void {
        if (this.isPaused || !Number.isFinite(deltaTime) || deltaTime <= 0) { return; }
        this.daySeconds += deltaTime * this.currentSpeed;
        // Settle every crossed day separately so later daily systems never skip a date.
        while (!this.isPaused && this.daySeconds >= GameRuntime.SECONDS_PER_DAY) {
            this.daySeconds -= GameRuntime.SECONDS_PER_DAY;
            this.advanceDay();
            if (onDay) { onDay(this); }
        }
    }

    private advanceDay(): void {
        const leapYear: boolean = this.currentYear % 4 === 0 && (this.currentYear % 100 !== 0 || this.currentYear % 400 === 0);
        const daysInMonth: number = this.currentMonth === 2 && leapYear ? 29 : GameRuntime.MONTH_DAYS[this.currentMonth - 1];
        this.completedDays++;
        this.currentDay++;
        if (this.currentDay <= daysInMonth) { return; }
        this.currentDay = 1;
        this.currentMonth++;
        if (this.currentMonth > 12) {
            this.currentMonth = 1;
            this.currentYear++;
        }
    }
}
