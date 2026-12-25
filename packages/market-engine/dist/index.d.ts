export interface MarketTickInput {
    providerName: string;
    price: number;
    volume24h?: number;
    bid?: number;
    ask?: number;
    change24hPct?: number;
    weight?: number;
}
export interface ComparisonSummary {
    assetSymbol: string;
    sourcesCount: number;
    minPrice: number;
    maxPrice: number;
    medianPrice: number;
    vwapPrice: number;
    spreadPct: number;
    bestBuySource: string;
    bestSellSource: string;
}
export interface OpenApiPreset {
    id: string;
    name: string;
    category: 'crypto_exchange' | 'crypto_aggregator' | 'trading_broker' | 'stock_global' | 'stock_idx';
    authType: string;
    sampleEndpoint: string;
    pricePath: string;
    volumePath: string;
    notes: string;
}
export declare const OPEN_API_CATALOG: OpenApiPreset[];
export declare function extractByPath(obj: any, dotPath: string): any;
export declare function computeComparison(assetSymbol: string, ticks: MarketTickInput[]): ComparisonSummary;
export declare function calcRSI(closes: number[], period?: number): number;
export declare function evaluateMarketSignal(params: {
    assetSymbol: string;
    spreadPct: number;
    change24hPct: number;
    rsiValue?: number;
}): {
    signalType: 'BUY' | 'SELL' | 'HOLD' | 'ARBITRAGE';
    score: number;
    summary: string;
};
export declare function validateOrderGuardrails(params: {
    orderAmount: number;
    maxBudgetPerTrade: number;
    dailyLossPct: number;
    dailyLossLimitPct: number;
}): {
    allowed: boolean;
    reason?: string;
};
