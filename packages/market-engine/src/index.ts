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

export const OPEN_API_CATALOG: OpenApiPreset[] = [
  { id: 'binance', name: 'Binance Public API', category: 'crypto_exchange', authType: 'Public (No Key)', sampleEndpoint: 'https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT', pricePath: 'lastPrice', volumePath: 'quoteVolume', notes: 'Spot/Futures ticker, OHLCV klines, WebSocket cepat.' },
  { id: 'bybit', name: 'Bybit Public API', category: 'crypto_exchange', authType: 'Public (No Key)', sampleEndpoint: 'https://api.bybit.com/v5/market/tickers?category=spot&symbol=BTCUSDT', pricePath: 'result.list[0].lastPrice', volumePath: 'result.list[0].turnover24h', notes: 'Spot, Perpetual Futures, Funding Rate, & Open Interest.' },
  { id: 'okx', name: 'OKX Public API', category: 'crypto_exchange', authType: 'Public (No Key)', sampleEndpoint: 'https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT', pricePath: 'data[0].last', volumePath: 'data[0].volCcy24h', notes: 'Multi-asset spot, margin, futures & options.' },
  { id: 'kraken', name: 'Kraken Public API', category: 'crypto_exchange', authType: 'Public (No Key)', sampleEndpoint: 'https://api.kraken.com/0/public/Ticker?pair=ETHUSD', pricePath: 'result.XETHZUSD.c[0]', volumePath: 'result.XETHZUSD.v[1]', notes: 'Exchange teregulasi US/EU dengan OHLC historis stabil.' },
  { id: 'indodax', name: 'Indodax Public API', category: 'crypto_exchange', authType: 'Public (No Key)', sampleEndpoint: 'https://indodax.com/api/ticker/btcidr', pricePath: 'ticker.last', volumePath: 'ticker.vol_idr', notes: 'Exchange lokal Indonesia (pair IDR).' },
  { id: 'coingecko', name: 'CoinGecko API', category: 'crypto_aggregator', authType: 'Free Demo Key', sampleEndpoint: 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd', pricePath: 'bitcoin.usd', volumePath: '', notes: 'Market Cap global, ribuan koin & DEX GeckoTerminal.' },
  { id: 'defillama', name: 'DefiLlama API', category: 'crypto_aggregator', authType: 'Public (No Key)', sampleEndpoint: 'https://coins.llama.fi/prices/current/coingecko:bitcoin', pricePath: 'coins.coingecko:bitcoin.price', volumePath: '', notes: 'TVL DeFi, yield pools, & harga token on-chain.' },
  { id: 'mt4-trade4', name: 'MetaTrader 4 / 5 (Trade4 Bridge)', category: 'trading_broker', authType: 'REST / ZeroMQ Bridge', sampleEndpoint: 'https://bridge.example.local/mt4/tick?symbol=XAUUSD', pricePath: 'bid', volumePath: '', notes: 'Forex, Gold (XAUUSD), Index & eksekusi EA MT4/MT5.' },
  { id: 'alpaca', name: 'Alpaca Markets API', category: 'trading_broker', authType: 'API Key (Paper Free)', sampleEndpoint: 'https://data.alpaca.markets/v2/stocks/AAPL/quotes/latest', pricePath: 'quote.ap', volumePath: '', notes: 'Paper & Live trading saham US + crypto.' },
  { id: 'finnhub', name: 'Finnhub Stock API', category: 'stock_global', authType: 'Free Key (60/min)', sampleEndpoint: 'https://finnhub.io/api/v1/quote?symbol=AAPL', pricePath: 'c', volumePath: '', notes: 'Quote real-time US, laporan fundamental & berita emiten.' },
  { id: 'twelvedata', name: 'Twelve Data API', category: 'stock_global', authType: 'Free Key (800/day)', sampleEndpoint: 'https://api.twelvedata.com/price?symbol=AAPL', pricePath: 'price', volumePath: '', notes: 'Saham global, forex, crypto & indikator teknikal.' },
  { id: 'invezgo-idx', name: 'Invezgo IDX API (Saham BEI)', category: 'stock_idx', authType: 'Freemium / Key', sampleEndpoint: 'https://api.invezgo.com/v1/idx/quote/BBCA', pricePath: 'close', volumePath: 'volume', notes: 'Data saham Indonesia (IDX), broker summary & foreign flow.' },
  { id: 'ruangapi-idx', name: 'RuangAPI IDX (Saham BEI)', category: 'stock_idx', authType: 'Freemium / Key', sampleEndpoint: 'https://api.ruangapi.id/v1/idx/BBCA', pricePath: 'price', volumePath: 'volume', notes: 'Endpoint JSON saham BEI & IHSG.' },
];

export function extractByPath(obj: any, dotPath: string): any {
  if (!obj || !dotPath) return undefined;
  const parts = String(dotPath)
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  let cur = obj;
  for (const p of parts) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[p];
  }
  return cur;
}

export function computeComparison(assetSymbol: string, ticks: MarketTickInput[]): ComparisonSummary {
  const valid = ticks.filter((t) => Number.isFinite(t.price) && t.price > 0);
  if (valid.length === 0) {
    return {
      assetSymbol,
      sourcesCount: 0,
      minPrice: 0,
      maxPrice: 0,
      medianPrice: 0,
      vwapPrice: 0,
      spreadPct: 0,
      bestBuySource: '-',
      bestSellSource: '-',
    };
  }

  const sorted = [...valid].sort((a, b) => a.price - b.price);
  const minItem = sorted[0];
  const maxItem = sorted[sorted.length - 1];
  const mid = Math.floor(sorted.length / 2);
  const medianPrice =
    sorted.length % 2 === 1 ? sorted[mid].price : (sorted[mid - 1].price + sorted[mid].price) / 2;

  let weightedSum = 0;
  let totalWeight = 0;
  for (const t of valid) {
    const w = t.volume24h && t.volume24h > 0 ? Math.log10(t.volume24h + 10) : t.weight || 1;
    weightedSum += t.price * w;
    totalWeight += w;
  }
  const vwapPrice = totalWeight > 0 ? weightedSum / totalWeight : medianPrice;
  const spreadPct = minItem.price > 0 ? ((maxItem.price - minItem.price) / minItem.price) * 100 : 0;

  return {
    assetSymbol,
    sourcesCount: valid.length,
    minPrice: round4(minItem.price),
    maxPrice: round4(maxItem.price),
    medianPrice: round4(medianPrice),
    vwapPrice: round4(vwapPrice),
    spreadPct: Math.round(spreadPct * 1000) / 1000,
    bestBuySource: minItem.providerName,
    bestSellSource: maxItem.providerName,
  };
}

export function calcRSI(closes: number[], period = 14): number {
  if (closes.length < 2) return 50;
  let gains = 0;
  let losses = 0;
  const start = Math.max(1, closes.length - period);
  for (let i = start; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  if (losses === 0) return gains > 0 ? 85 : 50;
  const rs = gains / losses;
  return Math.round((100 - 100 / (1 + rs)) * 10) / 10;
}

export function evaluateMarketSignal(params: {
  assetSymbol: string;
  spreadPct: number;
  change24hPct: number;
  rsiValue?: number;
}): { signalType: 'BUY' | 'SELL' | 'HOLD' | 'ARBITRAGE'; score: number; summary: string } {
  const rsi = params.rsiValue ?? 50;
  if (params.spreadPct >= 0.35) {
    return {
      signalType: 'ARBITRAGE',
      score: Math.min(95, Math.round(65 + params.spreadPct * 20)),
      summary: `Spread antar-exchange ${params.spreadPct}% terdeteksi pada ${params.assetSymbol}.`,
    };
  }
  if (rsi <= 35 || params.change24hPct >= 3) {
    return {
      signalType: 'BUY',
      score: Math.min(92, Math.round(70 + Math.abs(params.change24hPct) * 2)),
      summary: `Sinyal BUY ${params.assetSymbol}: RSI ${rsi}, perubahan 24j ${params.change24hPct}%.`,
    };
  }
  if (rsi >= 72 || params.change24hPct <= -4) {
    return {
      signalType: 'SELL',
      score: Math.min(90, Math.round(68 + Math.abs(params.change24hPct) * 2)),
      summary: `Sinyal SELL/Take-Profit ${params.assetSymbol}: RSI ${rsi}, perubahan 24j ${params.change24hPct}%.`,
    };
  }
  return {
    signalType: 'HOLD',
    score: 58,
    summary: `Konsolidasi wajar pada ${params.assetSymbol} (RSI ${rsi}, spread ${params.spreadPct}%).`,
  };
}

export function validateOrderGuardrails(params: {
  orderAmount: number;
  maxBudgetPerTrade: number;
  dailyLossPct: number;
  dailyLossLimitPct: number;
}): { allowed: boolean; reason?: string } {
  if (params.orderAmount <= 0) {
    return { allowed: false, reason: 'Nominal order harus lebih besar dari 0.' };
  }
  if (params.orderAmount > params.maxBudgetPerTrade) {
    return {
      allowed: false,
      reason: `Order ($${params.orderAmount}) melebihi batas max_budget_per_trade ($${params.maxBudgetPerTrade}).`,
    };
  }
  if (Math.abs(params.dailyLossPct) >= params.dailyLossLimitPct) {
    return {
      allowed: false,
      reason: `Kill-Switch aktif: kerugian harian (${params.dailyLossPct}%) mencapai batas (${params.dailyLossLimitPct}%).`,
    };
  }
  return { allowed: true };
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
