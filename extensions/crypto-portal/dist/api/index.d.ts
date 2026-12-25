export interface StratumExtensionContext {
    app: any;
    db: any;
    eventBus: any;
    log: any;
    manifest: Record<string, any>;
}
export declare function register(ctx: StratumExtensionContext): Promise<void>;
