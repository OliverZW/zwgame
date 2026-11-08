import { Color, gfx, Material, Mesh, MeshRenderer, Node, Size, Terrain, utils } from 'cc';

export class WorldHexGrid {
    private terrain: Terrain | null = null;
    private mesh: Mesh | null = null;
    private material: Material | null = null;

    public constructor(private readonly node: Node) { this.node.active = false; }

    public initialize(terrain: Terrain): void {
        if (!Number.isFinite(terrain.tileSize) || terrain.tileSize <= 0) { throw new Error('Invalid terrain tile size for hex grid'); }
        this.terrain = terrain;
    }

    public setVisible(visible: boolean): void {
        if (visible && !this.mesh) { this.build(); }
        this.node.active = visible && this.mesh !== null;
    }

    public dispose(): void {
        if (this.node.isValid) {
            this.node.active = false;
            const renderer: MeshRenderer | null = this.node.getComponent(MeshRenderer);
            if (renderer) { renderer.mesh = null; renderer.setSharedMaterial(null, 0); }
        }
        this.mesh?.destroy();
        this.material?.destroy();
        this.mesh = null;
        this.material = null;
        this.terrain = null;
    }

    private build(): void {
        const terrain: Terrain | null = this.terrain;
        if (!terrain) { return; }
        const renderer: MeshRenderer | null = this.node.getComponent(MeshRenderer);
        if (!renderer) { throw new Error('WorldHexGrid is missing MeshRenderer'); }
        const size: Size = terrain.size;
        // Debug spacing follows scene terrain resolution.
        const radius: number = terrain.tileSize * 2;
        const spacing: number = Math.sqrt(3) * radius;
        const positions: number[] = [];
        const edges: Set<string> = new Set<string>();
        for (let row: number = -1; row <= Math.ceil(size.height / (1.5 * radius)) + 1; row++) {
            for (let column: number = -Math.ceil(row / 2) - 1; column <= Math.ceil(size.width / spacing - row / 2) + 1; column++) {
                const x: number = spacing * (column + row / 2);
                const z: number = 1.5 * radius * row;
                for (let side: number = 0; side < 6; side++) {
                    const a: number = (30 + side * 60) * Math.PI / 180;
                    const b: number = a + Math.PI / 3;
                    const x1: number = x + radius * Math.cos(a);
                    const z1: number = z + radius * Math.sin(a);
                    const x2: number = x + radius * Math.cos(b);
                    const z2: number = z + radius * Math.sin(b);
                    const first: string = `${Math.round(x1 * 10000)},${Math.round(z1 * 10000)}`;
                    const second: string = `${Math.round(x2 * 10000)},${Math.round(z2 * 10000)}`;
                    const key: string = first < second ? `${first}:${second}` : `${second}:${first}`;
                    if (edges.has(key)) { continue; }
                    edges.add(key);
                    this.addEdge(terrain, positions, x1, z1, x2, z2);
                }
            }
        }
        this.mesh = utils.createMesh({ positions, primitiveMode: gfx.PrimitiveMode.LINE_LIST }, undefined, { calculateBounds: true });
        this.material = new Material();
        // Mesh topology alone does not select the draw mode: the material pass must also use lines.
        // Material.overridePipelineStates only works on MaterialInstance, so supply states at initialization.
        this.material.initialize({
            effectName: 'builtin-unlit',
            states: {
                primitive: gfx.PrimitiveMode.LINE_LIST,
                // Opaque terrain blocks may draw after this mesh; retain line depth so they cannot erase it.
                depthStencilState: { depthTest: true, depthWrite: true },
            },
        });
        this.material.setProperty('mainColor', new Color(224, 208, 151, 255));
        this.node.setWorldPosition(terrain.node.worldPosition);
        renderer.mesh = this.mesh;
        renderer.setSharedMaterial(this.material, 0);
    }

    private addEdge(terrain: Terrain, positions: number[], x1: number, z1: number, x2: number, z2: number): void {
        const size: Size = terrain.size;
        const dx: number = x2 - x1;
        const dz: number = z2 - z1;
        let start: number = 0;
        let end: number = 1;
        for (const axis of [{ origin: x1, delta: dx, max: size.width }, { origin: z1, delta: dz, max: size.height }]) {
            if (Math.abs(axis.delta) < 0.000001) {
                if (axis.origin < 0 || axis.origin > axis.max) { return; }
            } else {
                const a: number = -axis.origin / axis.delta;
                const b: number = (axis.max - axis.origin) / axis.delta;
                start = Math.max(start, Math.min(a, b));
                end = Math.min(end, Math.max(a, b));
            }
        }
        if (start >= end) { return; }
        const cuts: number[] = [start, end];
        // Terrain triangles change plane at tile X/Z lines and the X+Z diagonal.
        for (const axis of [{ origin: x1, delta: dx }, { origin: z1, delta: dz }, { origin: x1 + z1, delta: dx + dz }]) {
            if (Math.abs(axis.delta) < 0.000001) { continue; }
            const first: number = Math.ceil(Math.min(axis.origin + axis.delta * start, axis.origin + axis.delta * end) / terrain.tileSize);
            const last: number = Math.floor(Math.max(axis.origin + axis.delta * start, axis.origin + axis.delta * end) / terrain.tileSize);
            for (let line: number = first; line <= last; line++) {
                const t: number = (line * terrain.tileSize - axis.origin) / axis.delta;
                if (t > start && t < end) { cuts.push(t); }
            }
        }
        cuts.sort((a: number, b: number): number => a - b);
        for (let step: number = 0; step < cuts.length - 1; step++) {
            if (cuts[step + 1] - cuts[step] < 0.000001) { continue; }
            for (const t of [cuts[step], cuts[step + 1]]) {
                const x: number = Math.max(0, Math.min(size.width, x1 + dx * t));
                const z: number = Math.max(0, Math.min(size.height, z1 + dz * t));
                const height: number | null = terrain.getHeightAt(x, z);
                if (height === null) { throw new Error('Cannot sample terrain for debug hex grid'); }
                positions.push(x, height + 0.25, z);
            }
        }
    }
}
