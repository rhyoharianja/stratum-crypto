import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Plug,
  Workflow,
  Bot,
  Coins,
  RefreshCw,
  ExternalLink,
  Zap,
  Play,
  CheckCircle2,
  Sun,
  Moon,
  LogOut,
  Plus,
  Radio,
  Type,
} from 'lucide-react';
import { LiveTradingChart } from './components/LiveTradingChart';

type TabKey = 'overview' | 'apis' | 'flows' | 'bots';

export const App: React.FC = () => {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('stratum_token'));
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [tab, setTab] = useState<TabKey>('overview');
  const [overview, setOverview] = useState<any>(null);
  const [openApis, setOpenApis] = useState<any[]>([]);
  const [appearance, setAppearance] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [liveStream, setLiveStream] = useState(true);
  const [lastLiveAt, setLastLiveAt] = useState<string>('');
  const [liveSourcesCount, setLiveSourcesCount] = useState<number>(0);
  const [textSize, setTextSize] = useState<string>(() => localStorage.getItem('stratum_text_size') || '16');

  // Login form
  const [email, setEmail] = useState('admin@stratum.local');
  const [password, setPassword] = useState('Stratum@2026!');

  // Bind source form
  const [bindAsset, setBindAsset] = useState('BTC/USDT');
  const [bindPreset, setBindPreset] = useState('binance');

  // New Bot form
  const [botForm, setBotForm] = useState({
    sessionName: 'Smart Screener & DCA',
    mode: 'paper_trading',
    intervalCron: '15m',
    assetSelection: 'auto_select',
    targetAssets: 'BTC/USDT,ETH/USDT,SOL/USDT',
    riskProfile: 'moderate',
    maxBudgetPerTrade: 250,
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.style.fontSize = `${textSize}px`;
    localStorage.setItem('stratum_text_size', textSize);
  }, [textSize]);

  const apiFetch = async (url: string, opts: RequestInit = {}) => {
    const res = await fetch(url, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.headers || {}),
      },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error || json?.message || 'Request failed');
    return json;
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [ov, apis, appCfg] = await Promise.all([
        apiFetch('/crypto/overview'),
        apiFetch('/crypto/open-apis'),
        apiFetch('/crypto/settings/appearance'),
      ]);
      setOverview(ov.data);
      setOpenApis(apis.data || []);
      setAppearance(appCfg.data);
    } catch (e: any) {
      setStatusMsg(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([
      apiFetch('/crypto/settings/appearance').catch(() => ({ data: {} })),
      apiFetch('/server/settings').catch(() => ({})),
    ]).then(([appRes, coreRes]) => {
      const appCfg = appRes?.data || {};
      const coreCfg = coreRes?.data || coreRes || {};
      const merged = {
        ...appCfg,
        ...(coreCfg.project_color ? { primary_color: coreCfg.project_color } : {}),
        ...(coreCfg.login_style ? { login_style: coreCfg.login_style } : {}),
        ...(coreCfg.login_background ? { login_background: coreCfg.login_background } : {}),
        ...(coreCfg.project_logo ? { logo_url: coreCfg.project_logo } : {}),
        ...(coreCfg.login_note ? { login_note: coreCfg.login_note } : {}),
      };
      setAppearance(merged);
      if (merged.primary_color) {
        document.documentElement.style.setProperty('--accent', merged.primary_color);
      }
    });
    if (token) loadData();
  }, [token]);

  useEffect(() => {
    if (!token || !liveStream) return;
    const ctrl = new AbortController();
    let active = true;

    const connectStream = async () => {
      try {
        const res = await fetch('/crypto/stream/live?assets=BTC/USDT,ETH/USDT&interval=5000', {
          headers: { Authorization: `Bearer ${token}` },
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (active) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const eventLine = frame.split('\n').find((l) => l.startsWith('event: '));
            const dataLine = frame.split('\n').find((l) => l.startsWith('data: '));
            if (eventLine?.slice(7).trim() === 'tick' && dataLine) {
              const payload = JSON.parse(dataLine.slice(6));
              setLastLiveAt(new Date(payload.timestamp).toLocaleTimeString());
              setLiveSourcesCount(Number(payload.liveSources || 0));
              setOverview((prev: any) =>
                prev
                  ? {
                      ...prev,
                      comparisons: payload.comparisons || prev.comparisons,
                      signals: payload.signals || prev.signals,
                      ticks: payload.ticks || prev.ticks,
                    }
                  : prev
              );
            }
          }
        }
      } catch {
        // Stream closed or aborted cleanly
      }
    };

    void connectStream();
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [token, liveStream]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    try {
      const res = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      const tok = res?.data?.access_token;
      if (tok) {
        localStorage.setItem('stratum_token', tok);
        setToken(tok);
      }
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const runCompare = async (assetSymbol: string) => {
    setStatusMsg(`Menjalankan komparasi multi-sumber untuk ${assetSymbol}...`);
    try {
      const res = await apiFetch('/crypto/compare/run', {
        method: 'POST',
        body: JSON.stringify({ assetSymbol }),
      });
      setStatusMsg(
        `Komparasi ${assetSymbol} selesai: Spread ${res.data?.comparison?.spread_pct}% (Buy: ${res.data?.comparison?.best_buy_source} → Sell: ${res.data?.comparison?.best_sell_source})`
      );
      await loadData();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const bindSource = async () => {
    try {
      await apiFetch('/crypto/sources/bind', {
        method: 'POST',
        body: JSON.stringify({ assetSymbol: bindAsset, presetId: bindPreset }),
      });
      setStatusMsg(`Berhasil mengikat sumber ${bindPreset} ke ${bindAsset}.`);
      await loadData();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const createBot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/crypto/bots', { method: 'POST', body: JSON.stringify(botForm) });
      setStatusMsg(`Bot session "${botForm.sessionName}" berhasil dibuat.`);
      await loadData();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const runBot = async (id: string) => {
    try {
      const res = await apiFetch(`/crypto/bots/${id}/run`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setStatusMsg(`Bot dijalankan: ${res.data?.action} ${res.data?.asset_symbol} (${res.data?.approval_status})`);
      await loadData();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const approveOrder = async (id: string) => {
    try {
      await apiFetch(`/crypto/bots/orders/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setStatusMsg('Order Semi-Auto disetujui & dieksekusi.');
      await loadData();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const semiManualTrade = async (assetSymbol: string, action: 'BUY' | 'SELL' | 'HOLD', amountUsd: number, executeNow: boolean) => {
    try {
      const res = await apiFetch('/crypto/trade/semi-manual', {
        method: 'POST',
        body: JSON.stringify({ assetSymbol, action, amountUsd, executeNow }),
      });
      setStatusMsg(`Trade Semi-Manual: ${res.data?.action} ${res.data?.asset_symbol} (${res.data?.approval_status})`);
      await loadData();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  if (!token) {
    const loginStyle = appearance?.login_style || 'right';
    const brandName = appearance?.brand_name || 'Stratum Crypto & Market Intelligence';
    const tagline = appearance?.tagline || 'Multi-Source Open API Analytics, Power BI, Auto-Flows & Trading Advisor';
    const loginBg = appearance?.login_background || 'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?auto=format&fit=crop&w=1920&q=80';
    const primary = appearance?.primary_color || '#f59e0b';
    const loginNote = appearance?.login_note || `© ${new Date().getFullYear()} ${brandName}`;

    const coverBlock = (
      <div
        style={{
          backgroundImage: `linear-gradient(135deg, rgba(9,13,22,0.82), rgba(15,23,42,0.58)), url(${loginBg})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          padding: 48,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          minHeight: 320,
        }}
      >
        <h1 style={{ fontSize: '2.1rem', margin: '0 0 10px', color: '#fff' }}>{brandName}</h1>
        <p style={{ color: '#cbd5e1', maxWidth: 520, lineHeight: 1.6 }}>{tagline}</p>
      </div>
    );

    const formBlock = (
      <div style={{ background: 'var(--surface)', padding: 40, display: 'flex', flexDirection: 'column', justifyContent: 'center', borderLeft: loginStyle === 'right' ? '1px solid var(--border)' : undefined, borderRight: loginStyle === 'left' ? '1px solid var(--border)' : undefined }}>
        {appearance?.logo_url && <img src={appearance.logo_url} alt={brandName} style={{ maxHeight: 42, objectFit: 'contain', marginBottom: 14, alignSelf: 'flex-start' }} />}
        <h2 style={{ margin: '0 0 6px' }}>Masuk ke Stratum Crypto</h2>
        <p style={{ color: 'var(--muted)', fontSize: '0.85rem', margin: '0 0 22px' }}>Gunakan akun Stratum Core Anda.</p>
        {statusMsg && <div style={{ marginBottom: 12, padding: 10, borderRadius: 8, background: 'rgba(251,113,133,0.15)', color: 'var(--rose)', fontSize: '0.8rem' }}>{statusMsg}</div>}
        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" type="email" required />
          <input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" type="password" required />
          <button type="submit" className="btn btn-primary" style={{ justifyContent: 'center', padding: '11px 16px', background: primary, borderColor: primary }}>
            Masuk ke Portal Crypto
          </button>
        </form>
        <div style={{ marginTop: 18, fontSize: '0.72rem', color: 'var(--muted)' }}>{loginNote}</div>
      </div>
    );

    if (loginStyle === 'classic') {
      return (
        <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20, backgroundImage: `linear-gradient(rgba(9,13,22,0.8), rgba(9,13,22,0.88)), url(${loginBg})`, backgroundSize: 'cover', backgroundPosition: 'center' }}>
          <div style={{ width: '100%', maxWidth: 440, borderRadius: 16, overflow: 'hidden', border: '1px solid var(--border)', boxShadow: '0 24px 60px rgba(0,0,0,0.45)' }}>
            {formBlock}
          </div>
        </div>
      );
    }

    return (
      <div className="login-wrap">
        {loginStyle === 'left' ? (
          <>
            {formBlock}
            {coverBlock}
          </>
        ) : (
          <>
            {coverBlock}
            {formBlock}
          </>
        )}
      </div>
    );
  }

  const assets = overview?.assets || [];
  const comparisons = overview?.comparisons || [];
  const signals = overview?.signals || [];
  const ticks = overview?.ticks || [];
  const portfolios = overview?.portfolios || [];
  const dataSources = overview?.dataSources || [];
  const flows = overview?.flows || [];
  const integrations = overview?.integrations || [];
  const bots = overview?.bots || [];
  const orders = overview?.orders || [];
  const totalPortfolio = portfolios.reduce((a: number, p: any) => a + Number(p.current_value || 0), 0);

  return (
    <div className="shell">
      {/* 1. Parent Icon Rail */}
      <aside className="rail">
        <div style={{ width: 38, height: 38, borderRadius: 10, background: 'var(--accent)', color: '#090d16', display: 'grid', placeItems: 'center', fontWeight: 900 }}>₿</div>
        <button className={`rail-btn ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')} title="Power BI & Market Overview"><LayoutDashboard size={18} /></button>
        <button className={`rail-btn ${tab === 'apis' ? 'active' : ''}`} onClick={() => setTab('apis')} title="Open API & Integration"><Plug size={18} /></button>
        <button className={`rail-btn ${tab === 'flows' ? 'active' : ''}`} onClick={() => setTab('flows')} title="Auto-Flows & Signals"><Workflow size={18} /></button>
        <button className={`rail-btn ${tab === 'bots' ? 'active' : ''}`} onClick={() => setTab('bots')} title="Auto-Bot & Advisor"><Bot size={18} /></button>
        <div style={{ flex: 1 }} />
        <button className="rail-btn" onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))} title="Toggle Theme">
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <button className="rail-btn" onClick={() => { localStorage.removeItem('stratum_token'); setToken(null); }} title="Logout">
          <LogOut size={17} />
        </button>
      </aside>

      {/* 2. Submenu Drawer */}
      <aside className="drawer">
        <div style={{ fontWeight: 800, fontSize: 15, padding: '4px 8px 10px' }}>Stratum Crypto</div>
        <div className="drawer-title">Analisa &amp; Power BI</div>
        <button className={`nav-item ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}><LayoutDashboard size={15} /> Market &amp; Power BI</button>
        <button className={`nav-item ${tab === 'apis' ? 'active' : ''}`} onClick={() => setTab('apis')}><Plug size={15} /> Open API &amp; Binder</button>
        <div className="drawer-title">Otomasi &amp; Bot</div>
        <button className={`nav-item ${tab === 'flows' ? 'active' : ''}`} onClick={() => setTab('flows')}><Workflow size={15} /> Auto-Flows &amp; Signals</button>
        <button className={`nav-item ${tab === 'bots' ? 'active' : ''}`} onClick={() => setTab('bots')}><Bot size={15} /> Auto-Bot &amp; Advisor</button>
        <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <a
            href={overview?.dashboardId ? `/admin/insights/${overview.dashboardId}` : '/admin/insights'}
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'center' }}
          >
            <ExternalLink size={14} /> Buka Power BI Insights
          </a>
        </div>
      </aside>

      {/* 3. Main Workspace */}
      <main className="main">
        <header className="topbar">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Stratum Crypto &amp; Market Intelligence</h1>
            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 3 }}>
              Multi-Source Open API Binding • Auto-Installed Stratum Crypto Dashboard (Power BI) • Auto-Flows &amp; Per-User Bot
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              className={`btn ${liveStream ? 'btn-emerald' : ''}`}
              onClick={() => setLiveStream((v) => !v)}
              title="Toggle Real-Time SSE Stream (5 detik)"
            >
              <Radio size={14} />
              {liveStream ? `LIVE 5s${lastLiveAt ? ` (${lastLiveAt})` : ''}` : 'Live Stream OFF'}
            </button>
            {liveStream && liveSourcesCount > 0 && (
              <span className="badge badge-buy">{liveSourcesCount} API Live</span>
            )}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: '1px solid var(--border)', borderRadius: 8, padding: '2px 8px', background: 'var(--surface-2)' }} title="Ukuran Teks">
              <Type size={13} />
              <select
                value={textSize}
                onChange={(e) => setTextSize(e.target.value)}
                aria-label="Ukuran Teks"
                style={{ border: 'none', background: 'transparent', padding: '4px 2px' }}
              >
                <option value="14">Teks Kecil</option>
                <option value="16">Teks Normal</option>
                <option value="18">Teks Besar</option>
                <option value="20">Teks Extra</option>
              </select>
            </div>
            <button className="btn" onClick={loadData} disabled={loading}><RefreshCw size={14} /> Refresh</button>
            <button className="btn btn-primary" onClick={() => runCompare('BTC/USDT')}><Zap size={14} /> Run Live Compare</button>
          </div>
        </header>

        {statusMsg && (
          <div className="card" style={{ padding: '10px 14px', borderColor: 'rgba(56,189,248,0.4)', background: 'rgba(56,189,248,0.08)', fontSize: 12.5 }}>
            {statusMsg}
          </div>
        )}

        {tab === 'overview' && (
          <>
            <div className="grid-4">
              <div className="card"><div style={{ fontSize: 12, color: 'var(--muted)' }}>Aset Watchlist</div><div style={{ fontSize: 28, fontWeight: 800, marginTop: 6 }}>{assets.length}</div></div>
              <div className="card"><div style={{ fontSize: 12, color: 'var(--muted)' }}>Sumber API Terikat</div><div style={{ fontSize: 28, fontWeight: 800, marginTop: 6, color: 'var(--sky)' }}>{dataSources.length}</div></div>
              <div className="card"><div style={{ fontSize: 12, color: 'var(--muted)' }}>Total Nilai Portofolio</div><div style={{ fontSize: 28, fontWeight: 800, marginTop: 6, color: 'var(--emerald)' }}>${totalPortfolio.toLocaleString('en-US', { maximumFractionDigits: 2 })}</div></div>
              <div className="card"><div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Bot &amp; Advisor Aktif</div><div style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: 6, color: 'var(--accent)' }}>{bots.length}</div></div>
            </div>

            <LiveTradingChart
              assets={assets}
              ticks={ticks}
              comparisons={comparisons}
              signals={signals}
              orders={orders}
              lastLiveAt={lastLiveAt}
              onSemiManualTrade={semiManualTrade}
              onApproveOrder={approveOrder}
              onRunCompare={runCompare}
            />

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 15 }}>Matriks Komparasi Multi-Exchange &amp; Arbitrase</h3>
                <a href={overview?.dashboardId ? `/admin/insights/${overview.dashboardId}` : '/admin/insights'} target="_blank" rel="noreferrer" className="btn">
                  <ExternalLink size={13} /> Stratum Crypto Dashboard (Power BI)
                </a>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Aset</th><th>Sumber</th><th>Min Price</th><th>Max Price</th><th>VWAP</th><th>Spread %</th><th>Best Buy → Sell</th><th>Aksi</th></tr>
                  </thead>
                  <tbody>
                    {comparisons.map((c: any) => (
                      <tr key={c.id || c.uuid || c.asset_symbol}>
                        <td><strong>{c.asset_symbol}</strong></td>
                        <td>{c.sources_count} API</td>
                        <td>${Number(c.min_price).toLocaleString()}</td>
                        <td>${Number(c.max_price).toLocaleString()}</td>
                        <td><strong>${Number(c.vwap_price).toLocaleString()}</strong></td>
                        <td><span className="badge badge-arb">{c.spread_pct}%</span></td>
                        <td>{c.best_buy_source} → {c.best_sell_source}</td>
                        <td><button className="btn" onClick={() => runCompare(c.asset_symbol)}><Play size={12} /> Sync</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid-2">
              <div className="card">
                <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Sinyal Teknikal &amp; Arbitrase Terbaru</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {signals.slice(0, 5).map((s: any, idx: number) => (
                    <div key={s.id || s.uuid || idx} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <strong>{s.asset_symbol} • {s.indicator}</strong>
                        <span className={`badge ${s.signal_type === 'BUY' ? 'badge-buy' : s.signal_type === 'ARBITRAGE' ? 'badge-arb' : 'badge-warn'}`}>{s.signal_type} ({s.score})</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{s.summary}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card">
                <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Portofolio &amp; Unrealized PnL</h3>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Aset</th><th>Qty</th><th>Avg Buy</th><th>Value</th><th>PnL</th></tr></thead>
                    <tbody>
                      {portfolios.map((p: any) => (
                        <tr key={p.id || p.uuid || p.asset_symbol}>
                          <td><strong>{p.asset_symbol}</strong></td>
                          <td>{p.quantity}</td>
                          <td>${Number(p.avg_buy_price).toLocaleString()}</td>
                          <td>${Number(p.current_value).toLocaleString()}</td>
                          <td><span className="badge badge-buy">+{p.pnl_pct}%</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'apis' && (
          <>
            <div className="card">
              <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Bind Aset ke Open API / External Integration</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <select value={bindAsset} onChange={(e) => setBindAsset(e.target.value)}>
                  {assets.map((a: any) => <option key={a.symbol} value={a.symbol}>{a.symbol} — {a.name}</option>)}
                </select>
                <select value={bindPreset} onChange={(e) => setBindPreset(e.target.value)}>
                  {openApis.map((p: any) => <option key={p.id} value={p.id}>{p.name} ({p.category})</option>)}
                </select>
                <button className="btn btn-primary" onClick={bindSource}><Plus size={14} /> Bind Sumber API</button>
              </div>
            </div>

            <div className="card">
              <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Katalog Open API Crypto, Trade4/MT4 &amp; Saham (IDX / Global)</h3>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Provider</th><th>Kategori</th><th>Auth / Free Tier</th><th>Price Path</th><th>Catatan</th></tr></thead>
                  <tbody>
                    {openApis.map((p: any) => (
                      <tr key={p.id}>
                        <td><strong>{p.name}</strong></td>
                        <td><span className="badge badge-arb">{p.category}</span></td>
                        <td>{p.authType}</td>
                        <td><code>{p.pricePath}</code></td>
                        <td style={{ color: 'var(--muted)' }}>{p.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === 'flows' && (
          <>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 15 }}>Analisa Flow Otomatis (Auto-Installed)</h3>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    Pilih External Integration Bridge untuk menghubungkan masing-masing flow ke API eksternal.
                  </div>
                </div>
                <span className="badge badge-buy">{flows.length} Flow Aktif • {integrations.length} Integrasi Tersedia</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
              {flows.map((f: any) => {
                let opts: Record<string, any> = {};
                try {
                  opts = typeof f.options === 'string' ? JSON.parse(f.options) : f.options || {};
                } catch {
                  opts = {};
                }
                const boundId = opts.boundIntegrationId || '';
                const boundIntegration = integrations.find((ig: any) => ig.id === boundId);
                return (
                  <div key={f.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>{f.name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 3 }}>{f.description}</div>
                      </div>
                      <span className="badge badge-buy">{f.status}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
                      <span style={{ color: 'var(--muted)' }}>Trigger:</span>
                      <code>{f.trigger}</code>
                      {opts.cron && <code>({opts.cron})</code>}
                    </div>
                    <div style={{ marginTop: 'auto', paddingTop: 8, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <label style={{ fontSize: 11.5, color: 'var(--muted)', fontWeight: 600 }}>External Integration Bridge</label>
                      <select
                        value={boundId}
                        onChange={async (e) => {
                          const integrationId = e.target.value;
                          if (!integrationId) return;
                          try {
                            await apiFetch('/crypto/flows/bind-integration', {
                              method: 'POST',
                              body: JSON.stringify({ flowId: f.id, integrationId }),
                            });
                            setStatusMsg(`Flow "${f.name}" berhasil dihubungkan ke External Integration.`);
                            await loadData();
                          } catch (err: any) {
                            setStatusMsg(err.message);
                          }
                        }}
                      >
                        <option value="">-- Pilih External Integration --</option>
                        {integrations.map((ig: any) => (
                          <option key={ig.id} value={ig.id}>
                            {ig.name} ({String(ig.protocol || 'rest').toUpperCase()})
                          </option>
                        ))}
                      </select>
                      {boundIntegration && (
                        <div style={{ fontSize: 11.5, color: 'var(--emerald)' }}>
                          Terhubung ke: <strong>{boundIntegration.name}</strong>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="card">
              <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Output Sinyal Terbaru dari Auto-Flows</h3>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Aset</th><th>Sinyal</th><th>Indikator</th><th>Skor</th><th>Ringkasan</th></tr></thead>
                  <tbody>
                    {signals.slice(0, 6).map((s: any, idx: number) => (
                      <tr key={s.id || s.uuid || idx}>
                        <td><strong>{s.asset_symbol}</strong></td>
                        <td><span className={`badge ${s.signal_type === 'BUY' ? 'badge-buy' : s.signal_type === 'ARBITRAGE' ? 'badge-arb' : 'badge-warn'}`}>{s.signal_type}</span></td>
                        <td>{s.indicator}</td>
                        <td>{s.score}</td>
                        <td style={{ color: 'var(--muted)' }}>{s.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === 'bots' && (
          <>
            <div className="card">
              <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Buat Bot Session &amp; Scheduled Advisor Per-User</h3>
              <form onSubmit={createBot} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                <input value={botForm.sessionName} onChange={(e) => setBotForm({ ...botForm, sessionName: e.target.value })} placeholder="Nama Session" required />
                <select value={botForm.mode} onChange={(e) => setBotForm({ ...botForm, mode: e.target.value })}>
                  <option value="paper_trading">Paper Trading (Simulasi)</option>
                  <option value="advisor_only">Advisor Only (Saran Saja)</option>
                  <option value="semi_auto">Semi-Auto (Konfirmasi User)</option>
                  <option value="auto_execute">Auto Execute (Trade-Only)</option>
                </select>
                <select value={botForm.intervalCron} onChange={(e) => setBotForm({ ...botForm, intervalCron: e.target.value })}>
                  <option value="5m">Tiap 5 Menit</option>
                  <option value="15m">Tiap 15 Menit</option>
                  <option value="1h">Tiap 1 Jam</option>
                  <option value="4h">Tiap 4 Jam</option>
                  <option value="1d">Harian</option>
                </select>
                <select value={botForm.assetSelection} onChange={(e) => setBotForm({ ...botForm, assetSelection: e.target.value })}>
                  <option value="auto_select">Auto-Select Screener</option>
                  <option value="manual">Manual Watchlist</option>
                </select>
                <input type="number" value={botForm.maxBudgetPerTrade} onChange={(e) => setBotForm({ ...botForm, maxBudgetPerTrade: Number(e.target.value) })} placeholder="Max Budget ($)" />
                <button type="submit" className="btn btn-primary"><Plus size={14} /> Buat Bot Session</button>
              </form>
            </div>

            <div className="grid-2">
              <div className="card">
                <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Daftar Bot Session Aktif</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {bots.map((b: any) => {
                    const botId = b.id || b.uuid;
                    return (
                    <div key={botId} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700 }}>{b.session_name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                          Mode: <code>{b.mode}</code> • Interval: <code>{b.interval_cron}</code> • Max: ${b.max_budget_per_trade} (TP {b.take_profit_pct}% / SL {b.stop_loss_pct}%)
                        </div>
                      </div>
                      <button className="btn btn-emerald" onClick={() => runBot(botId)}><Play size={13} /> Run Now</button>
                    </div>
                    );
                  })}
                </div>
              </div>

              <div className="card">
                <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Riwayat Saran &amp; Order Bot</h3>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Aset</th><th>Aksi</th><th>Mode</th><th>Status</th><th>Alasan / Aksi</th></tr></thead>
                    <tbody>
                      {orders.map((o: any) => {
                        const orderId = o.id || o.uuid;
                        return (
                        <tr key={orderId}>
                          <td><strong>{o.asset_symbol}</strong></td>
                          <td><span className="badge badge-buy">{o.action}</span></td>
                          <td>{o.execution_mode}</td>
                          <td><span className="badge badge-warn">{o.approval_status}</span></td>
                          <td>
                            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{o.ai_reasoning}</div>
                            {o.approval_status === 'pending' && (
                              <button className="btn btn-emerald" style={{ marginTop: 6 }} onClick={() => approveOrder(orderId)}>
                                <CheckCircle2 size={12} /> Setujui &amp; Beli
                              </button>
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
};
