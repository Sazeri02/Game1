import { TransformNode, type Scene } from "../engine/babylon";
export class Pool {
    public readonly root: TransformNode;
    constructor(scene: Scene) {
        this.root = new TransformNode("pool", scene);
    }
    public update(_dt: number): void {}
}
