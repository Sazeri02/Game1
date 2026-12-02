import { SportEvent } from "./base";

export class Swimming extends SportEvent {
    protected setup(): void {}
    protected async script(): Promise<void> {
        await this.showIntro();
        this.finish(this.field.map((c) => ({ competitor: c, value: Math.random() * 10 })));
    }
    protected tick(): void {}
    public dispose(): void {}
}
