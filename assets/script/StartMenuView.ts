import { Button, isValid, Node } from 'cc';
import { GameView } from './UIManager';
import { button } from './ViewNodes';

export class StartMenuView implements GameView {
    public readonly prefabPath: string = 'prefab/start/StartMenu';
    private startButton: Node | null = null;
    public constructor(private readonly onStart: () => void) {}
    public prepare(root: Node): void {
        this.startButton = button(root, 'StartGameButton');
        this.startButton.on(Button.EventType.CLICK, this.onStart);
    }
    public dispose(): void {
        if (this.startButton && isValid(this.startButton, true)) {
            this.startButton.off(Button.EventType.CLICK, this.onStart);
        }
        this.startButton = null;
    }
}

