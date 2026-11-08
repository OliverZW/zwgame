import { Camera, EventMouse, EventTouch, Game, game, input, Input, Mat4, Node, Quat, Rect, screen, Size, Terrain, UITransform, Vec2, Vec3 } from 'cc';

export class WorldMapCamera {
    private static readonly MIN_HALF_HEIGHT: number = 8;
    private static readonly CLIP_PADDING: number = 10;
    private static readonly MIN_PITCH: number = 45;
    private static readonly MAX_PITCH: number = 80;
    private enabled: boolean = false;
    private dragging: boolean = false;
    private rotating: boolean = false;
    private previous: Vec2 | null = null;
    private readonly touches: Map<number, Vec2> = new Map<number, Vec2>();
    private pitchDegrees: number = 60;
    private readonly rotation: Quat = new Quat();
    private topBar: UITransform | null = null;
    private readonly inputBlockers: UITransform[] = [];
    private terrain: Terrain | null = null;
    private screenWidth: number = 0;
    private screenHeight: number = 0;
    private readonly viewport: Rect = new Rect();
    private groundY: number = 0;
    private highestY: number = 0;
    private readonly focus: Vec3 = new Vec3();
    private readonly terrainToWorld: Mat4 = new Mat4();
    private readonly inverseTerrain: Mat4 = new Mat4();
    private readonly localFocus: Vec3 = new Vec3();
    private readonly projected: Vec3 = new Vec3();
    private readonly local: Vec3 = new Vec3();

    public constructor(private readonly camera: Camera) {}

    public enable(terrain: Terrain, topBar: Node, initialFocus: Vec3, highestObjectY: number): void {
        this.terrain = terrain;
        this.topBar = topBar.getComponent(UITransform);
        if (this.enabled) { return; }
        // Creator's built-in terrain shader applies translation only, ignoring node scale and rotation.
        Mat4.fromTranslation(this.terrainToWorld, terrain.node.worldPosition);
        Mat4.invert(this.inverseTerrain, this.terrainToWorld);
        this.groundY = Infinity;
        this.highestY = highestObjectY;
        const count: number[] = terrain.vertexCount;
        for (let z: number = 0; z < count[1]; z++) {
            for (let x: number = 0; x < count[0]; x++) {
                this.local.set(x * terrain.tileSize, terrain.getHeight(x, z), z * terrain.tileSize);
                Vec3.transformMat4(this.projected, this.local, this.terrainToWorld);
                this.groundY = Math.min(this.groundY, this.projected.y);
                this.highestY = Math.max(this.highestY, this.projected.y);
            }
        }
        this.focus.set(initialFocus.x, this.groundY, initialFocus.z);
        this.enabled = true;
        input.on(Input.EventType.MOUSE_DOWN, this.mouseDown, this);
        input.on(Input.EventType.MOUSE_MOVE, this.mouseMove, this);
        input.on(Input.EventType.MOUSE_UP, this.mouseUp, this);
        input.on(Input.EventType.MOUSE_WHEEL, this.mouseWheel, this);
        input.on(Input.EventType.TOUCH_START, this.touchStart, this);
        input.on(Input.EventType.TOUCH_MOVE, this.touchMove, this);
        input.on(Input.EventType.TOUCH_END, this.touchEnd, this);
        input.on(Input.EventType.TOUCH_CANCEL, this.touchEnd, this);
        game.on(Game.EVENT_HIDE, this.resetInput, this);
        this.setPitch(-this.camera.node.eulerAngles.x);
    }

    public dispose(): void {
        if (!this.enabled) { return; }
        this.enabled = false;
        input.off(Input.EventType.MOUSE_DOWN, this.mouseDown, this);
        input.off(Input.EventType.MOUSE_MOVE, this.mouseMove, this);
        input.off(Input.EventType.MOUSE_UP, this.mouseUp, this);
        input.off(Input.EventType.MOUSE_WHEEL, this.mouseWheel, this);
        input.off(Input.EventType.TOUCH_START, this.touchStart, this);
        input.off(Input.EventType.TOUCH_MOVE, this.touchMove, this);
        input.off(Input.EventType.TOUCH_END, this.touchEnd, this);
        input.off(Input.EventType.TOUCH_CANCEL, this.touchEnd, this);
        game.off(Game.EVENT_HIDE, this.resetInput, this);
        this.resetInput();
        this.topBar = null;
        this.inputBlockers.length = 0;
        this.terrain = null;
    }

    public update(): void {
        const size: Size = screen.windowSize;
        const rect: Rect = this.camera.rect;
        if (this.enabled && (size.width !== this.screenWidth || size.height !== this.screenHeight ||
            rect.x !== this.viewport.x || rect.y !== this.viewport.y || rect.width !== this.viewport.width || rect.height !== this.viewport.height)) {
            this.constrain();
        }
    }

    private adjustPitch(delta: number): void {
        if (!this.enabled || !Number.isFinite(delta)) { return; }
        this.setPitch(this.pitchDegrees + delta);
    }

    public setInputBlockers(nodes: ReadonlyArray<Node>): void {
        this.inputBlockers.length = 0;
        for (const node of nodes) {
            const transform: UITransform | null = node.getComponent(UITransform);
            if (transform) { this.inputBlockers.push(transform); }
        }
    }

    private blocked(point: Vec2): boolean {
        if (this.topBar !== null && this.topBar.isValid && this.topBar.node.activeInHierarchy && this.topBar.hitTest(point)) {
            return true;
        }
        for (const transform of this.inputBlockers) {
            if (transform.isValid && transform.node.activeInHierarchy && transform.hitTest(point)) { return true; }
        }
        return false;
    }

    private mouseDown(event: EventMouse): void {
        const point: Vec2 = event.getLocation();
        const button: number = event.getButton();
        // Creator dispatches a simulated touch before every mouse-down, including right-click.
        // Give the mouse ownership of this gesture instead of rejecting it as concurrent touch input.
        this.touches.clear();
        if ((button !== EventMouse.BUTTON_LEFT && button !== EventMouse.BUTTON_RIGHT) ||
            this.dragging || this.blocked(point)) { return; }
        this.dragging = true;
        this.rotating = button === EventMouse.BUTTON_RIGHT;
        this.previous = point;
    }

    private mouseMove(event: EventMouse): void {
        if (!this.dragging || !this.previous || this.touches.size > 0) { return; }
        // A panel may consume mouse-up; recover when the next move reports the active button released.
        if (event.getButton() !== (this.rotating ? EventMouse.BUTTON_RIGHT : EventMouse.BUTTON_LEFT)) {
            this.resetInput();
            return;
        }
        const point: Vec2 = event.getLocation();
        if (this.rotating) {
            const height: number = screen.windowSize.height * this.camera.rect.height;
            if (height > 0) { this.adjustPitch((point.y - this.previous.y) / height * 90); }
        } else {
            this.pan(this.previous, point);
        }
        this.previous = point;
    }

    private mouseUp(event: EventMouse): void {
        if (event.getButton() === (this.rotating ? EventMouse.BUTTON_RIGHT : EventMouse.BUTTON_LEFT)) {
            this.dragging = false;
            this.rotating = false;
            this.previous = null;
        }
    }

    private mouseWheel(event: EventMouse): void {
        if (this.blocked(event.getLocation())) { return; }
        this.zoom(Math.exp(-event.getScrollY() * 0.0015));
    }

    private resetInput(): void {
        this.touches.clear();
        this.dragging = false;
        this.rotating = false;
        this.previous = null;
    }

    private setPitch(degrees: number): void {
        if (!Number.isFinite(degrees)) { return; }
        this.pitchDegrees = Math.max(WorldMapCamera.MIN_PITCH, Math.min(WorldMapCamera.MAX_PITCH, degrees));
        Quat.fromEuler(this.rotation, -this.pitchDegrees, 0, 0);
        this.camera.node.setWorldRotation(this.rotation);
        this.constrain();
    }

    private touchStart(event: EventTouch): void {
        if (this.dragging) { return; }
        for (const touch of event.getTouches()) {
            const point: Vec2 = touch.getLocation();
            if (!this.touches.has(touch.getID()) && !this.blocked(point)) { this.touches.set(touch.getID(), point); }
        }
        this.dragging = false;
        this.rotating = false;
        this.previous = null;
    }

    private touchMove(event: EventTouch): void {
        if (this.dragging) { return; }
        if (this.touches.size > 2) {
            for (const touch of event.getTouches()) {
                if (this.touches.has(touch.getID())) { this.touches.set(touch.getID(), touch.getLocation()); }
            }
            return;
        }
        const before: Vec2 = new Vec2();
        let first: Vec2 | null = null;
        let oldDistance: number = 0;
        this.touches.forEach((point: Vec2): void => {
            Vec2.add(before, before, point);
            if (first) { oldDistance = Vec2.distance(first, point); } else { first = point; }
        });
        if (this.touches.size < 1) { return; }
        before.multiplyScalar(1 / this.touches.size);
        for (const touch of event.getTouches()) {
            if (this.touches.has(touch.getID())) { this.touches.set(touch.getID(), touch.getLocation()); }
        }
        const after: Vec2 = new Vec2();
        first = null;
        let newDistance: number = 0;
        this.touches.forEach((point: Vec2): void => {
            Vec2.add(after, after, point);
            if (first) { newDistance = Vec2.distance(first, point); } else { first = point; }
        });
        after.multiplyScalar(1 / this.touches.size);
        this.pan(before, after);
        if (this.touches.size === 2 && oldDistance > 0 && newDistance > 0) { this.zoom(oldDistance / newDistance); }
    }

    private touchEnd(event: EventTouch): void {
        for (const touch of event.getTouches()) { this.touches.delete(touch.getID()); }
    }

    private ground(point: Vec2): Vec3 | null {
        const size: Size = screen.windowSize;
        const rect: Rect = this.camera.rect;
        const width: number = size.width * rect.width;
        const height: number = size.height * rect.height;
        const forward: Vec3 = this.camera.node.forward;
        if (width <= 0 || height <= 0 || forward.y >= -0.00001) { return null; }
        const x: number = ((point.x - size.width * rect.x) / width * 2 - 1) * this.camera.orthoHeight * width / height;
        const y: number = ((point.y - size.height * rect.y) / height * 2 - 1) * this.camera.orthoHeight;
        const right: Vec3 = this.camera.node.right;
        const up: Vec3 = this.camera.node.up;
        const dy: number = right.y * x + up.y * y;
        return new Vec3(this.focus.x + right.x * x + up.x * y - forward.x * dy / forward.y,
            this.groundY, this.focus.z + right.z * x + up.z * y - forward.z * dy / forward.y);
    }

    private pan(from: Vec2, to: Vec2): void {
        const before: Vec3 | null = this.ground(from);
        const after: Vec3 | null = this.ground(to);
        if (!before || !after) { return; }
        this.focus.x += before.x - after.x;
        this.focus.z += before.z - after.z;
        this.constrain();
    }

    private zoom(factor: number): void {
        if (!Number.isFinite(factor) || factor <= 0) { return; }
        this.camera.orthoHeight = Math.max(WorldMapCamera.MIN_HALF_HEIGHT, this.camera.orthoHeight * factor);
        this.constrain();
    }

    private constrain(): void {
        if (!this.terrain || !this.terrain.isValid || !this.terrain.node.isValid) { return; }
        const windowSize: Size = screen.windowSize;
        this.screenWidth = windowSize.width;
        this.screenHeight = windowSize.height;
        const rect: Rect = this.camera.rect;
        this.viewport.set(rect);
        if (windowSize.width <= 0 || windowSize.height <= 0 || rect.width <= 0 || rect.height <= 0) { return; }
        const aspect: number = windowSize.width * this.camera.rect.width / (windowSize.height * this.camera.rect.height);
        const node: Node = this.camera.node;
        const forward: Vec3 = node.forward;
        if (forward.y >= -0.00001) { return; }
        const terrainSize: Size = this.terrain.size;
        if (terrainSize.width <= 0 || terrainSize.height <= 0) { return; }
        Vec3.transformMat4(this.localFocus, this.focus, this.inverseTerrain);
        const right: Vec3 = node.right;
        const up: Vec3 = node.up;
        let minX: number = Infinity;
        let maxX: number = -Infinity;
        let minZ: number = Infinity;
        let maxZ: number = -Infinity;
        let depthExtent: number = 0;
        for (const sx of [-1, 1]) {
            for (const sy of [-1, 1]) {
                const dx: number = right.x * sx * aspect + up.x * sy;
                const dy: number = right.y * sx * aspect + up.y * sy;
                const dz: number = right.z * sx * aspect + up.z * sy;
                this.projected.set(this.focus.x + dx - forward.x * dy / forward.y,
                    this.groundY, this.focus.z + dz - forward.z * dy / forward.y);
                Vec3.transformMat4(this.local, this.projected, this.inverseTerrain);
                const x: number = this.local.x - this.localFocus.x;
                const z: number = this.local.z - this.localFocus.z;
                depthExtent = Math.max(depthExtent, Math.abs(dy / forward.y));
                minX = Math.min(minX, x);
                maxX = Math.max(maxX, x);
                minZ = Math.min(minZ, z);
                maxZ = Math.max(maxZ, z);
            }
        }
        const margin: number = 0.1;
        // Keep the whole visible height range inside the terrain, so rays cannot enter below an open outer cliff.
        const elevationDistance: number = (this.highestY - this.groundY) / forward.y;
        this.projected.set(this.focus.x + forward.x * elevationDistance, this.highestY,
            this.focus.z + forward.z * elevationDistance);
        Vec3.transformMat4(this.local, this.projected, this.inverseTerrain);
        const elevationX: number = this.local.x - this.localFocus.x;
        const elevationZ: number = this.local.z - this.localFocus.z;
        const availableX: number = Math.max(0, terrainSize.width - margin * 2 - Math.abs(elevationX));
        const availableZ: number = Math.max(0, terrainSize.height - margin * 2 - Math.abs(elevationZ));
        const maxHeight: number = Math.min(availableX / (maxX - minX), availableZ / (maxZ - minZ));
        if (!Number.isFinite(maxHeight) || maxHeight <= 0) { return; }
        this.camera.orthoHeight = Math.min(Math.max(WorldMapCamera.MIN_HALF_HEIGHT, this.camera.orthoHeight), maxHeight);
        const height: number = this.camera.orthoHeight;
        this.localFocus.x = Math.max(margin - minX * height - Math.min(0, elevationX),
            Math.min(terrainSize.width - margin - maxX * height - Math.max(0, elevationX), this.localFocus.x));
        this.localFocus.z = Math.max(margin - minZ * height - Math.min(0, elevationZ),
            Math.min(terrainSize.height - margin - maxZ * height - Math.max(0, elevationZ), this.localFocus.z));
        Vec3.transformMat4(this.focus, this.localFocus, this.terrainToWorld);
        // A wide orthographic viewport can put the ground behind the near plane at a fixed camera altitude.
        const depth: number = depthExtent * height;
        const distance: number = Math.max(50 / -forward.y,
            depth + (this.highestY - this.groundY) / -forward.y + this.camera.near + WorldMapCamera.CLIP_PADDING);
        this.camera.far = Math.max(1000, distance + depth + WorldMapCamera.CLIP_PADDING);
        node.setWorldPosition(this.focus.x - forward.x * distance,
            this.groundY - forward.y * distance, this.focus.z - forward.z * distance);
    }
}
