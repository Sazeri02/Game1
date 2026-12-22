import type { AbstractEngine } from "core/Engines/abstractEngine";
import type { RenderTargetTexture } from "core/Materials/Textures/renderTargetTexture";
import type { FreeCamera, Scene } from "../engine/babylon";
import type { Shot } from "./camera";

/** Where one of the pictures goes, as shares of the screen from its bottom left corner. */
export interface Pane {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** Two stand side by side, three and four share a square. */
export function panes(n: number): Pane[] {
    if (n < 2) return [{ x: 0, y: 0, w: 1, h: 1 }];
    if (n === 2) return [0, 1].map((i) => ({ x: i / 2, y: 0, w: 0.5, h: 1 }));
    return Array.from({ length: n }, (_, i) => ({ x: (i % 2) / 2, y: i < 2 ? 0.5 : 0, w: 0.5, h: 0.5 }));
}

/**
 * Several cameras on the same moment, each with its own part of the screen. There is still only one
 * camera and one set of plates: for each picture in turn the camera is stood somewhere else, the engine is
 * told that the screen is only as large as that part of it, and the last pass is printed where it belongs.
 */
export class SplitView {
    private _shots: (() => Shot)[] = [];
    private _panes: Pane[] = [];
    private _at = 0;
    private readonly _offset = { x: 0, y: 0 };

    /**
     * @param onView the camera has been moved to this shot, for the picture about to be drawn
     * @param plates what has to be drawn again for each picture (the depth and normals the ink is found in)
     */
    constructor(
        private readonly _engine: AbstractEngine,
        private readonly _scene: Scene,
        private readonly _camera: FreeCamera,
        private readonly _onView: (shot: Shot, index: number) => void,
        plates: () => RenderTargetTexture | null
    ) {
        // whatever is drawn straight to the screen goes to its own part of it
        const engine = _engine as unknown as { _viewport(x: number, y: number, w: number, h: number): void; _currentRenderTarget: unknown };
        const place = engine._viewport.bind(engine);
        engine._viewport = (x, y, w, h) => (this.count && !engine._currentRenderTarget ? place(x + this._offset.x, y + this._offset.y, w, h) : place(x, y, w, h));
        _scene.onBeforeRenderObservable.add(() => (this._at = 0));
        _scene.onBeforeCameraRenderObservable.add(() => this.count && this._next());
        // (the engine draws those once a frame, for its one camera)
        _scene._gatherActiveCameraRenderTargetsStage.push({
            index: 0,
            component: null!,
            action: (targets) => {
                const again = this.count && this._at > 1 ? plates() : null;
                if (again) targets.pushNoDuplicate(again);
            },
        });
    }

    /** How many pictures there are; 0 is the usual single one. */
    public get count(): number {
        return this._shots.length;
    }

    public get panes(): readonly Pane[] {
        return this._panes;
    }

    /** Splits the screen between these shots (asked for every frame), or gives it back. */
    public show(shots: (() => Shot)[] | null): void {
        this._shots = shots && shots.length > 1 ? shots : [];
        this._panes = panes(this.count);
        this._scene.activeCameras = this._shots.map(() => this._camera);
        this._scene.activeCamera = this._camera;
        this.fit();
    }

    /** The screen may have changed size. */
    public fit(): void {
        if (!this.count) {
            this._engine.framebufferDimensionsObject = null;
            this._engine.onResizeObservable.notifyObservers(this._engine);
            return;
        }
        const canvas = this._engine.getRenderingCanvas()!;
        const { w, h } = this._panes[0];
        this._engine.framebufferDimensionsObject = { framebufferWidth: Math.floor(canvas.width * w), framebufferHeight: Math.floor(canvas.height * h) };
    }

    private _next(): void {
        const i = this._at++ % this.count;
        const canvas = this._engine.getRenderingCanvas()!;
        this._offset.x = Math.round(this._panes[i].x * canvas.width);
        this._offset.y = Math.round(this._panes[i].y * canvas.height);
        const shot = this._shots[i]();
        const c = this._camera;
        c.position.copyFrom(shot.position);
        c.setTarget(shot.target);
        if (shot.fov) c.fov = shot.fov;
        this._scene.updateTransformMatrix(true);
        this._onView(shot, i);
    }
}
