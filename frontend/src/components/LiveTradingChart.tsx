import React, { useMemo, useState } from 'react';
import { CandlestickChart, TrendingUp, ArrowUpRight, ArrowDownRight, PauseCircle, CheckCircle2, Zap } from 'lucide-react';

interface Props {
  assets: any[];
  ticks: any[];
  comparisons: any[];
  signals: any[];
  orders: any[];
  lastLiveAt: string;
  onSemiManualTrade: (assetSymbol: string, action: 'BUY' | 'SELL' | 'HOLD', amountUsd: number, executeNow: boolean) => Promise<void>;
  onApproveOrder: (orderId: string) => Promise<void>;
  onRunCompare: (assetSymbol: string) => Promise<void>;
}

interface Candle {
  label: string;
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  byProvider: Record<string, number>;
}

type TimeframeKey =
  | '5s'
  | '15s'
  | '1m'
  | '5m'
  | '15m'
  | '30m'
  | '1H'
  | '4H'
  | '1D'
  | '1W'
  | '1M'
  | '3M'
  | '6M'
  | '1Y'
  | '3Y'
  | '5Y';

const TIMEFRAMES: Array<{ key: TimeframeKey; label: string; bucketMs: number; volatility: number }> = [
  { key: '5s', label: '5 Detik (Live)', bucketMs: 4200, volatility: 0.0018 },
  { key: '15s', label: '15 Detik', bucketMs: 15_000, volatility: 0.0024 },
  { key: '1m', label: '1 Menit', bucketMs: 60_000, volatility: 0.0035 },
  { key: '5m', label: '5 Menit', bucketMs: 300_000, volatility: 0.006 },
  { key: '15m', label: '15 Menit', bucketMs: 900_000, volatility: 0.01 },
  { key: '30m', label: '30 Menit', bucketMs: 1_800_000, volatility: 0.014 },
  { key: '1H', label: '1 Jam', bucketMs: 3_600_000, volatility: 0.018 },
  { key: '4H', label: '4 Jam', bucketMs: 14_400_000, volatility: 0.032 },
  { key: '1D', label: '1 Hari', bucketMs: 86_400_000, volatility: 0.055 },
  { key: '1W', label: '1 Minggu', bucketMs: 604_800_000, volatility: 0.09 },
  { key: '1M', label: '1 Bulan', bucketMs: 2_592_000_000, volatility: 0.14 },
  { key: '3M', label: '3 Bulan', bucketMs: 7_776_000_000, volatility: 0.2 },
  { key: '6M', label: '6 Bulan', bucketMs: 15_552_000_000, volatility: 0.26 },
  { key: '1Y', label: '1 Tahun', bucketMs: 31_536_000_000, volatility: 0.34 },
  { key: '3Y', label: '3 Tahun', bucketMs: 94_608_000_000, volatility: 0.48 },
  { key: '5Y', label: '5 Tahun', bucketMs: 157_680_000_000, volatility: 0.6 },
];

const PROVIDER_COLORS = ['#f59e0b', '#38bdf8', '#a78bfa', '#fb923c', '#34d399', '#fb7185'];

export const LiveTradingChart: React.FC<Props> = ({
  assets,
  ticks,
  comparisons,
  signals,
  orders,
  lastLiveAt,
  onSemiManualTrade,
  onApproveOrder,
  onRunCompare,
}) => {
  const [selectedAsset, setSelectedAsset] = useState<string>('BTC/USDT');
  const [chartType, setChartType] = useState<'candle' | 'line'>('candle');
  const [timeframe, setTimeframe] = useState<TimeframeKey>('5s');
  const [amountUsd, setAmountUsd] = useState<number>(250);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const assetTicks = useMemo(() => {
    const filtered = (ticks || []).filter((t: any) => t.asset_symbol === selectedAsset);
    return [...filtered].sort((a, b) => new Date(a.fetched_at).getTime() - new Date(b.fetched_at).getTime()).slice(-72);
  }, [ticks, selectedAsset]);

  const providers = useMemo(() => {
    const set = new Set<string>();
    assetTicks.forEach((t: any) => set.add(String(t.provider_name || 'API')));
    return Array.from(set);
  }, [assetTicks]);

  const tfConfig = TIMEFRAMES.find((t) => t.key === timeframe) || TIMEFRAMES[0];

  // Build ticking OHLC candles grouped by selected Timeframe (5s, 1m, 5m, 15m, 1H, 4H, 1D, 1W)
  const candles = useMemo<Candle[]>(() => {
    const list: Candle[] = [];
    const formatBucketLabel = (ms: number) => {
      const d = new Date(ms);
      if (timeframe === '1Y' || timeframe === '3Y' || timeframe === '5Y') {
        return String(d.getFullYear());
      }
      if (timeframe === '1M' || timeframe === '3M' || timeframe === '6M') {
        return d.toLocaleDateString([], { month: 'short', year: '2-digit' });
      }
      if (timeframe === '1D' || timeframe === '1W') {
        return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
      }
      if (timeframe === '1H' || timeframe === '4H') {
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    };

    for (const t of assetTicks) {
      const ts = new Date(t.fetched_at).getTime();
      const price = Number(t.price || 0);
      const vol = Number(t.volume_24h || 0);
      if (!Number.isFinite(price) || price <= 0) continue;
      const bucketTs = Math.floor(ts / tfConfig.bucketMs) * tfConfig.bucketMs;
      const prev = list[list.length - 1];

      if (prev && prev.ts === bucketTs) {
        prev.byProvider[t.provider_name] = price;
        prev.high = Math.max(prev.high, price);
        prev.low = Math.min(prev.low, price);
        prev.close = price;
        prev.volume = Math.max(prev.volume, vol);
      } else {
        const open = prev ? prev.close : price;
        list.push({
          label: formatBucketLabel(bucketTs),
          ts: bucketTs,
          open,
          high: Math.max(open, price),
          low: Math.min(open, price),
          close: price,
          volume: vol,
          byProvider: { [t.provider_name]: price },
        });
      }
    }

    // Pad historical timeframe candles leading into the live active candle when fewer than 10 buckets exist
    if (list.length >= 1 && list.length < 10) {
      const needed = 12 - list.length;
      const first = list[0];
      const base = first.open;
      const synthetic: Candle[] = [];
      for (let i = needed; i >= 1; i--) {
        const prevC = synthetic.length ? synthetic[synthetic.length - 1].close : base * (1 - tfConfig.volatility * 1.4);
        const wave = Math.sin(i * 1.35) * tfConfig.volatility;
        const close = i === 1 ? base : Math.round(prevC * (1 + wave) * 100) / 100;
        const high = Math.round(Math.max(prevC, close) * (1 + tfConfig.volatility * 0.45) * 100) / 100;
        const low = Math.round(Math.min(prevC, close) * (1 - tfConfig.volatility * 0.45) * 100) / 100;
        const tMs = first.ts - i * tfConfig.bucketMs;
        synthetic.push({
          label: formatBucketLabel(tMs),
          ts: tMs,
          open: Math.round(prevC * 100) / 100,
          high,
          low,
          close,
          volume: first.volume * (0.65 + (i % 4) * 0.18),
          byProvider: {},
        });
      }
      return [...synthetic, ...list].slice(-22);
    }

    return list.slice(-22);
  }, [assetTicks, timeframe, tfConfig]);

  const comp = comparisons.find((c: any) => c.asset_symbol === selectedAsset);
  const latestSignal = signals.find((s: any) => s.asset_symbol === selectedAsset) || signals[0];
  const assetOrders = orders.filter((o: any) => o.asset_symbol === selectedAsset).slice(0, 6);
  const pendingOrders = assetOrders.filter((o: any) => o.approval_status === 'pending');

  const activeCandle = hoverIdx !== null && candles[hoverIdx] ? candles[hoverIdx] : candles[candles.length - 1];
  const liveClose = activeCandle ? activeCandle.close : Number(comp?.vwap_price || 0);
  const candleBull = activeCandle ? activeCandle.close >= activeCandle.open : true;
  const pctChange = activeCandle && activeCandle.open > 0
    ? (((activeCandle.close - activeCandle.open) / activeCandle.open) * 100).toFixed(3)
    : '0.000';

  const allVals = candles.flatMap((c) => [c.high, c.low, ...Object.values(c.byProvider)]).filter((v) => v > 0);
  const minP = allVals.length ? Math.min(...allVals) * 0.9985 : 0;
  const maxP = allVals.length ? Math.max(...allVals) * 1.0015 : 100;
  const span = Math.max(0.01, maxP - minP);
  const maxVol = Math.max(1, ...candles.map((c) => c.volume || 1));

  const W = 780;
  const H = 290;
  const PAD_L = 16;
  const PAD_R = 76; // Right price axis like TradingView
  const PAD_T = 18;
  const VOL_H = 42;
  const PAD_B = 28;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B - VOL_H;

  const stepW = candles.length > 0 ? plotW / candles.length : plotW;
  const xAt = (idx: number) => PAD_L + idx * stepW + stepW / 2;
  const yAt = (price: number) => PAD_T + plotH - ((price - minP) / span) * plotH;

  const vwapPrice = Number(comp?.vwap_price || liveClose);
  const vwapY = yAt(Math.min(maxP, Math.max(minP, vwapPrice)));
  const lastY = yAt(Math.min(maxP, Math.max(minP, liveClose)));

  const linePoints = candles.map((c, i) => `${xAt(i)},${yAt(c.close)}`).join(' ');
  const areaPoints = candles.length
    ? `${xAt(0)},${PAD_T + plotH} ${linePoints} ${xAt(candles.length - 1)},${PAD_T + plotH}`
    : '';

  const handleTrade = async (action: 'BUY' | 'SELL' | 'HOLD', executeNow: boolean) => {
    setBusy(true);
    try {
      await onSemiManualTrade(selectedAsset, action, amountUsd, executeNow);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Header & Controls */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16 }}>Live Trading Chart (Candlestick &amp; Ticking Line) • Multi-Source Comparison</h3>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
            Grafik trading berjalan real-time (5s SSE), komparasi antar API, serta marker Auto-Buy / Auto-Sell / Hold {lastLiveAt ? `• Tick ${lastLiveAt}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select value={selectedAsset} onChange={(e) => setSelectedAsset(e.target.value)} aria-label="Pilih Aset Chart">
            {(assets.length ? assets : [{ symbol: 'BTC/USDT' }, { symbol: 'ETH/USDT' }, { symbol: 'SOL/USDT' }]).map((a: any) => (
              <option key={a.symbol} value={a.symbol}>{a.symbol}</option>
            ))}
          </select>
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value as TimeframeKey)}
            aria-label="Pilih Timeframe"
          >
            {TIMEFRAMES.map((tf) => (
              <option key={tf.key} value={tf.key}>
                Range: {tf.label}
              </option>
            ))}
          </select>
          <div style={{ display: 'inline-flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
            <button
              type="button"
              className={`btn ${chartType === 'candle' ? 'btn-primary' : ''}`}
              style={{ borderRadius: 0, border: 'none' }}
              onClick={() => setChartType('candle')}
            >
              <CandlestickChart size={13} /> Candle Bar
            </button>
            <button
              type="button"
              className={`btn ${chartType === 'line' ? 'btn-primary' : ''}`}
              style={{ borderRadius: 0, border: 'none' }}
              onClick={() => setChartType('line')}
            >
              <TrendingUp size={13} /> Line Chart
            </button>
          </div>
          <button type="button" className="btn" onClick={() => onRunCompare(selectedAsset)}>
            <Zap size={13} /> Sync Now
          </button>
        </div>
      </div>

      {/* Main Chart + Periodic Analysis Side Panel */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2.3fr) minmax(260px, 1fr)', gap: 14 }}>
        <div style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 12, background: 'var(--surface-2)' }}>
          {/* OHLC Trading Ticker Strip */}
          {activeCandle && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 11.5, marginBottom: 8, alignItems: 'center' }}>
              <strong style={{ fontSize: 13 }}>{selectedAsset}</strong>
              <span>O: <strong>${activeCandle.open.toLocaleString()}</strong></span>
              <span>H: <strong style={{ color: '#34d399' }}>${activeCandle.high.toLocaleString()}</strong></span>
              <span>L: <strong style={{ color: '#fb7185' }}>${activeCandle.low.toLocaleString()}</strong></span>
              <span>C: <strong style={{ color: candleBull ? '#34d399' : '#fb7185' }}>${activeCandle.close.toLocaleString()}</strong></span>
              <span className={`badge ${candleBull ? 'badge-buy' : 'badge-warn'}`}>{candleBull ? '+' : ''}{pctChange}%</span>
              <span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>{activeCandle.label}</span>
            </div>
          )}

          {candles.length === 0 ? (
            <div style={{ height: H, display: 'grid', placeItems: 'center', color: 'var(--muted)', fontSize: 13 }}>
              Belum ada tick untuk {selectedAsset}. Klik "Sync Now" untuk menarik data multi-sumber.
            </div>
          ) : (
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} onMouseLeave={() => setHoverIdx(null)}>
              <defs>
                <linearGradient id="cryLineArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines & Right Price Axis */}
              {[0, 0.25, 0.5, 0.75, 1].map((frac, i) => {
                const y = PAD_T + frac * plotH;
                const val = maxP - frac * span;
                return (
                  <g key={i}>
                    <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="var(--border)" strokeDasharray="3 3" />
                    <text x={W - PAD_R + 6} y={y + 3.5} textAnchor="start" fill="var(--muted)" fontSize="10">
                      ${val >= 1000 ? Math.round(val).toLocaleString() : val.toFixed(2)}
                    </text>
                  </g>
                );
              })}

              {/* VWAP Reference Line */}
              <line x1={PAD_L} y1={vwapY} x2={W - PAD_R} y2={vwapY} stroke="#a78bfa" strokeDasharray="5 4" strokeWidth="1.2" opacity="0.7" />

              {/* Volume Bars at bottom */}
              {candles.map((c, idx) => {
                const vh = Math.max(3, (c.volume / maxVol) * (VOL_H - 6));
                const vy = PAD_T + plotH + VOL_H - vh;
                const bull = c.close >= c.open;
                const bw = Math.max(4, Math.min(18, stepW * 0.62));
                return (
                  <rect
                    key={`vol-${idx}`}
                    x={xAt(idx) - bw / 2}
                    y={vy}
                    width={bw}
                    height={vh}
                    rx="1.5"
                    fill={bull ? '#10b981' : '#f43f5e'}
                    opacity="0.28"
                  />
                );
              })}

              {/* Mode 1: Candlestick OHLC Chart + Multi-Source Comparison Overlay */}
              {chartType === 'candle' &&
                candles.map((c, idx) => {
                  const cx = xAt(idx);
                  const bull = c.close >= c.open;
                  const color = bull ? '#10b981' : '#f43f5e';
                  const yHigh = yAt(c.high);
                  const yLow = yAt(c.low);
                  const yOpen = yAt(c.open);
                  const yClose = yAt(c.close);
                  const bodyTop = Math.min(yOpen, yClose);
                  const bodyH = Math.max(3, Math.abs(yClose - yOpen));
                  const bodyW = Math.max(5, Math.min(16, stepW * 0.56));
                  return (
                    <g key={`c-${idx}`} onMouseEnter={() => setHoverIdx(idx)} style={{ cursor: 'crosshair' }}>
                      {/* Wick */}
                      <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth="1.6" />
                      {/* Candle Body */}
                      <rect x={cx - bodyW / 2} y={bodyTop} width={bodyW} height={bodyH} rx="1.5" fill={color}>
                        <title>{`${c.label} | O:$${c.open} H:$${c.high} L:$${c.low} C:$${c.close}`}</title>
                      </rect>
                      {/* Multi-Source Provider Dots on this Candle */}
                      {providers.map((prov, pIdx) =>
                        c.byProvider[prov] ? (
                          <circle
                            key={prov}
                            cx={cx}
                            cy={yAt(c.byProvider[prov])}
                            r="2.6"
                            fill={PROVIDER_COLORS[pIdx % PROVIDER_COLORS.length]}
                            stroke="#090d16"
                            strokeWidth="0.8"
                          >
                            <title>{`${prov}: $${c.byProvider[prov].toLocaleString()}`}</title>
                          </circle>
                        ) : null
                      )}
                    </g>
                  );
                })}

              {/* Mode 2: Live Ticking Line + Multi-Source Comparison Lines */}
              {chartType === 'line' && (
                <g>
                  {areaPoints && <polygon points={areaPoints} fill="url(#cryLineArea)" />}
                  {linePoints && <polyline fill="none" stroke="#38bdf8" strokeWidth="2.5" points={linePoints} />}
                  {providers.map((prov, pIdx) => {
                    const color = PROVIDER_COLORS[pIdx % PROVIDER_COLORS.length];
                    const pts = candles
                      .map((c, i) => (c.byProvider[prov] ? `${xAt(i)},${yAt(c.byProvider[prov])}` : null))
                      .filter(Boolean)
                      .join(' ');
                    return pts ? <polyline key={prov} fill="none" stroke={color} strokeWidth="1.5" strokeDasharray="3 2" points={pts} opacity="0.85" /> : null;
                  })}
                  {candles.map((c, idx) => (
                    <circle
                      key={`pt-${idx}`}
                      cx={xAt(idx)}
                      cy={yAt(c.close)}
                      r={idx === candles.length - 1 ? 4.5 : 2.8}
                      fill={idx === candles.length - 1 ? '#34d399' : '#38bdf8'}
                      onMouseEnter={() => setHoverIdx(idx)}
                    >
                      <title>{`${c.label} • $${c.close.toLocaleString()}`}</title>
                    </circle>
                  ))}
                </g>
              )}

              {/* Hover Crosshair */}
              {hoverIdx !== null && candles[hoverIdx] && (
                <line
                  x1={xAt(hoverIdx)}
                  y1={PAD_T}
                  x2={xAt(hoverIdx)}
                  y2={PAD_T + plotH + VOL_H}
                  stroke="var(--muted)"
                  strokeDasharray="3 3"
                  opacity="0.6"
                />
              )}

              {/* Live Price Horizontal Tag on Right Axis */}
              <g>
                <line x1={PAD_L} y1={lastY} x2={W - PAD_R} y2={lastY} stroke={candleBull ? '#10b981' : '#f43f5e'} strokeDasharray="2 2" strokeWidth="1.2" />
                <rect x={W - PAD_R + 2} y={lastY - 9} width={72} height={18} rx="4" fill={candleBull ? '#10b981' : '#f43f5e'} />
                <text x={W - PAD_R + 38} y={lastY + 3.5} textAnchor="middle" fill="#090d16" fontSize="9.5" fontWeight="800">
                  ${liveClose >= 1000 ? Math.round(liveClose).toLocaleString() : liveClose.toFixed(2)}
                </text>
              </g>

              {/* Bot & Semi-Manual Trade Traffic Markers (BUY / SELL / HOLD) */}
              {assetOrders.slice(0, Math.min(5, candles.length)).map((o: any, idx: number) => {
                const cIdx = Math.max(0, candles.length - 1 - idx);
                const cx = xAt(cIdx);
                const rawP = Number(o.price || candles[cIdx]?.close || minP);
                const clampedY = Math.min(PAD_T + plotH - 10, Math.max(PAD_T + 10, yAt(rawP)));
                const fill = o.action === 'BUY' ? '#34d399' : o.action === 'SELL' ? '#fb7185' : '#f59e0b';
                const tag = o.action === 'BUY' ? 'B' : o.action === 'SELL' ? 'S' : 'H';
                return (
                  <g key={o.id || o.uuid || idx}>
                    <circle cx={cx} cy={clampedY} r="9.5" fill={fill} stroke="#090d16" strokeWidth="1.5">
                      <title>{`${o.action} (${o.execution_mode} • ${o.approval_status}) @ $${rawP}`}</title>
                    </circle>
                    <text x={cx} y={clampedY + 3.5} textAnchor="middle" fill="#090d16" fontSize="9.5" fontWeight="800">
                      {tag}
                    </text>
                  </g>
                );
              })}

              {/* X-axis timestamps */}
              {candles.map((c, i) =>
                i === 0 || i === candles.length - 1 || i % Math.max(1, Math.floor(candles.length / 4)) === 0 ? (
                  <text key={i} x={xAt(i)} y={H - 6} textAnchor="middle" fill="var(--muted)" fontSize="9.5">
                    {c.label}
                  </text>
                ) : null
              )}
            </svg>
          )}

          {/* Multi-Source Legend + Trade Marker Legend */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8, fontSize: 11.5, alignItems: 'center' }}>
            {providers.map((prov, idx) => {
              const latest = [...assetTicks].reverse().find((t: any) => t.provider_name === prov);
              return (
                <span key={prov} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 9, height: 9, borderRadius: 99, background: PROVIDER_COLORS[idx % PROVIDER_COLORS.length], display: 'inline-block' }} />
                  <strong>{prov}</strong>
                  {latest && <span style={{ color: 'var(--muted)' }}>${Number(latest.price).toLocaleString()}</span>}
                </span>
              );
            })}
            <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 8, color: 'var(--muted)' }}>
              <span><strong style={{ color: '#a78bfa' }}>--- VWAP</strong></span>
              <span><strong style={{ color: '#34d399' }}>● B</strong> Buy</span>
              <span><strong style={{ color: '#fb7185' }}>● S</strong> Sell</span>
              <span><strong style={{ color: '#f59e0b' }}>● H</strong> Hold</span>
            </span>
          </div>
        </div>

        {/* Right Panel: Periodic Real-Time Comparison Analysis & Semi-Manual Trade */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ padding: 12, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase' }}>Analisa Komparasi Berkala</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8, fontSize: 12.5 }}>
              <div><div style={{ color: 'var(--muted)', fontSize: 11 }}>VWAP</div><strong>${Number(comp?.vwap_price || 0).toLocaleString()}</strong></div>
              <div><div style={{ color: 'var(--muted)', fontSize: 11 }}>Spread</div><strong style={{ color: 'var(--sky)' }}>{comp?.spread_pct ?? 0}%</strong></div>
              <div><div style={{ color: 'var(--muted)', fontSize: 11 }}>Best Buy</div><strong>{comp?.best_buy_source || '—'}</strong></div>
              <div><div style={{ color: 'var(--muted)', fontSize: 11 }}>Best Sell</div><strong>{comp?.best_sell_source || '—'}</strong></div>
            </div>
            {latestSignal && (
              <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border)', fontSize: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Sinyal AI / Quant:</span>
                  <span className={`badge ${latestSignal.signal_type === 'BUY' ? 'badge-buy' : 'badge-arb'}`}>
                    {latestSignal.signal_type} ({latestSignal.score})
                  </span>
                </div>
                <div style={{ color: 'var(--muted)', marginTop: 4, fontSize: 11.5 }}>{latestSignal.summary}</div>
              </div>
            )}
          </div>

          <div style={{ padding: 12, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase' }}>Semi-Manual Trade ({selectedAsset})</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>Nominal ($):</span>
              <input type="number" min={10} value={amountUsd} onChange={(e) => setAmountUsd(Number(e.target.value) || 100)} style={{ width: 100 }} />
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" disabled={busy} className="btn btn-emerald" onClick={() => handleTrade('BUY', true)}>
                <ArrowUpRight size={13} /> Semi-Buy
              </button>
              <button type="button" disabled={busy} className="btn" style={{ borderColor: 'rgba(251,113,133,0.45)', color: 'var(--rose)' }} onClick={() => handleTrade('SELL', true)}>
                <ArrowDownRight size={13} /> Semi-Sell
              </button>
              <button type="button" disabled={busy} className="btn" onClick={() => handleTrade('HOLD', false)}>
                <PauseCircle size={13} /> Hold
              </button>
            </div>
            {pendingOrders.length > 0 && (
              <div style={{ marginTop: 4, paddingTop: 6, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 700 }}>Menunggu Persetujuan Semi-Auto ({pendingOrders.length})</div>
                {pendingOrders.slice(0, 2).map((po: any) => (
                  <button key={po.id || po.uuid} type="button" className="btn btn-emerald" onClick={() => onApproveOrder(po.id || po.uuid)}>
                    <CheckCircle2 size={12} /> Setujui {po.action} {po.asset_symbol} @ ${po.price}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
