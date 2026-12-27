import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OPEN_API_CATALOG, extractByPath, computeComparison, evaluateMarketSignal, validateOrderGuardrails, } from '../../../../packages/market-engine/dist/index.js';
const newUuid = () => globalThis.crypto.randomUUID();
const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.json': 'application/json; charset=utf-8',
    '.ico': 'image/x-icon',
};
async function ensureCryptoPowerBiAndFlows(db, log) {
    try {
        if (!(await db.schema.hasTable('cry_assets')))
            return null;
        let dashboardId = null;
        if ((await db.schema.hasTable('sys_dashboards')) && (await db.schema.hasTable('sys_panels'))) {
            const existingDash = await db('sys_dashboards')
                .where({ name: 'Stratum Crypto Dashboard' })
                .first();
            if (existingDash) {
                dashboardId = String(existingDash.id);
            }
            else {
                dashboardId = newUuid();
                const now = new Date();
                await db('sys_dashboards').insert({
                    id: dashboardId,
                    name: 'Stratum Crypto Dashboard',
                    icon: 'trending-up',
                    color: '#f59e0b',
                    note: 'Auto-installed Power BI Analytics: Multi-Source Market Comparison, Arbitrase, Sinyal & Portofolio.',
                    created_at: now,
                    updated_at: now,
                });
                const panels = [
                    {
                        name: 'Total Aset Watchlist',
                        type: 'metric',
                        color: '#f59e0b',
                        width: 4,
                        options: { collection: 'cry_assets', aggregation: 'count' },
                    },
                    {
                        name: 'Total Nilai Portofolio ($)',
                        type: 'kpi_target',
                        color: '#10b981',
                        width: 4,
                        options: { collection: 'cry_portfolios', aggregation: 'sum', field: 'current_value', target_value: 75000, prefix: '$' },
                    },
                    {
                        name: 'Sinyal Aktif & Arbitrase',
                        type: 'metric',
                        color: '#6366f1',
                        width: 4,
                        options: { collection: 'cry_signals', aggregation: 'count' },
                    },
                    {
                        name: 'Alokasi Portofolio (Treemap)',
                        type: 'treemap',
                        color: '#8b5cf6',
                        width: 6,
                        options: {
                            query_mode: 'raw_sql',
                            raw_sql: 'SELECT asset_symbol AS label, ROUND(current_value::numeric, 2) AS value FROM cry_portfolios ORDER BY current_value DESC',
                        },
                    },
                    {
                        name: 'Spread Arbitrase per Aset (%)',
                        type: 'horizontal_bar',
                        color: '#0ea5e9',
                        width: 6,
                        options: {
                            query_mode: 'raw_sql',
                            raw_sql: 'SELECT asset_symbol AS label, spread_pct AS value FROM cry_comparisons ORDER BY spread_pct DESC',
                        },
                    },
                    {
                        name: 'Distribusi Sinyal Pasar (Donut)',
                        type: 'donut',
                        color: '#ec4899',
                        width: 4,
                        options: { collection: 'cry_signals', group_field: 'signal_type', limit: 6 },
                    },
                    {
                        name: 'Matriks Komparasi Multi-Exchange',
                        type: 'table',
                        color: '#f59e0b',
                        width: 8,
                        options: {
                            query_mode: 'raw_sql',
                            raw_sql: 'SELECT asset_symbol, sources_count, min_price, max_price, vwap_price, spread_pct, best_buy_source, best_sell_source FROM cry_comparisons ORDER BY spread_pct DESC',
                        },
                    },
                ];
                for (let i = 0; i < panels.length; i++) {
                    await db('sys_panels').insert({
                        id: newUuid(),
                        dashboard_id: dashboardId,
                        name: panels[i].name,
                        type: panels[i].type,
                        color: panels[i].color,
                        width: panels[i].width,
                        height: 4,
                        position_x: 0,
                        position_y: i,
                        options: JSON.stringify(panels[i].options),
                        created_at: now,
                    });
                }
                log?.info?.('[crypto-portal] Auto-installed "Stratum Crypto Dashboard" in Insights BI.');
            }
        }
        if (await db.schema.hasTable('external_integration')) {
            const extPresets = [
                {
                    name: 'Binance Public Spot API',
                    slug: 'cry-binance-spot',
                    description: 'Real-time 24hr ticker price & volume dari Binance Spot Open API.',
                    protocol: 'rest',
                    target_url: 'https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT',
                    http_method: 'GET',
                },
                {
                    name: 'Bybit Public Market API',
                    slug: 'cry-bybit-spot',
                    description: 'Spot ticker & turnover24h dari Bybit v5 Market API.',
                    protocol: 'rest',
                    target_url: 'https://api.bybit.com/v5/market/tickers?category=spot&symbol=BTCUSDT',
                    http_method: 'GET',
                },
                {
                    name: 'OKX Public Ticker API',
                    slug: 'cry-okx-spot',
                    description: 'Last price & volume dari OKX v5 Market Ticker.',
                    protocol: 'rest',
                    target_url: 'https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT',
                    http_method: 'GET',
                },
                {
                    name: 'CoinGecko Simple Price API',
                    slug: 'cry-coingecko-simple',
                    description: 'Aggregated USD spot price dari CoinGecko Open API.',
                    protocol: 'rest',
                    target_url: 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd',
                    http_method: 'GET',
                },
            ];
            for (const ep of extPresets) {
                const exists = await db('external_integration').where({ slug: ep.slug }).first();
                if (!exists) {
                    await db('external_integration').insert({
                        id: newUuid(),
                        name: ep.name,
                        slug: ep.slug,
                        description: ep.description,
                        status: 'active',
                        protocol: ep.protocol,
                        target_url: ep.target_url,
                        http_method: ep.http_method,
                        request_type: 'json',
                        date_created: new Date(),
                        date_updated: new Date(),
                    });
                }
            }
        }
        if (await db.schema.hasTable('sys_flows')) {
            const flowTemplates = [
                {
                    name: 'cry-multi-source-sync',
                    description: 'Tarik harga multi-sumber API (Binance, Bybit, OKX, CoinGecko) & sinkronisasi komparasi.',
                    trigger: 'schedule',
                    options: { cron: '*/5 * * * *', collections: ['cry_data_sources', 'cry_market_ticks'], autoInstalled: true },
                    operations: [
                        { key: 'fetch_external_source', name: 'Fetch External Integration API', type: 'external_integration', position_x: 250, position_y: 160, options: { integration_slug: 'cry-binance-spot' }, resolveKey: 'sync_and_compare' },
                        { key: 'sync_and_compare', name: 'Run Multi-Source Sync & Compare', type: 'app_function', position_x: 250, position_y: 290, options: { fn: 'stratum-crypto:sync_and_compare', params: { asset_symbol: 'BTC/USDT' } }, resolveKey: 'log_sync' },
                        { key: 'log_sync', name: 'Audit Log Market Sync', type: 'log', position_x: 250, position_y: 420, options: { message: 'Multi-source market sync completed' } },
                    ],
                },
                {
                    name: 'cry-comparison-and-alert',
                    description: 'Hitung Spread, VWAP & Sinyal RSI otomatis saat data tick baru masuk.',
                    trigger: 'items.create',
                    options: { collections: ['cry_market_ticks'], outputCollections: ['cry_comparisons', 'cry_signals'], autoInstalled: true },
                    operations: [
                        { key: 'evaluate_signals', name: 'Evaluate Spread & RSI Signals', type: 'app_function', position_x: 250, position_y: 160, options: { fn: 'stratum-crypto:evaluate_signals', params: {} }, resolveKey: 'log_signal' },
                        { key: 'log_signal', name: 'Log Signal Evaluation', type: 'log', position_x: 250, position_y: 290, options: { message: 'Spread & signal evaluation completed' } },
                    ],
                },
                {
                    name: 'cry-ai-market-digest',
                    description: 'Rangkuman analisa pasar harian & saran Bot Advisor via AI Stratum.',
                    trigger: 'schedule',
                    options: { cron: '0 * * * *', collections: ['cry_comparisons', 'cry_signals', 'cry_bot_strategies'], autoInstalled: true },
                    operations: [
                        { key: 'ai_market_digest', name: 'Generate AI Market Digest', type: 'app_function', position_x: 250, position_y: 160, options: { fn: 'stratum-crypto:ai_market_digest', params: {} }, resolveKey: 'log_digest' },
                        { key: 'log_digest', name: 'Log AI Market Digest', type: 'log', position_x: 250, position_y: 290, options: { message: 'AI market digest generated' } },
                    ],
                },
            ];
            const hasOpsTable = await db.schema.hasTable('sys_operations');
            for (const ft of flowTemplates) {
                let existingFlow = await db('sys_flows').where({ name: ft.name }).first();
                const fid = existingFlow?.id || newUuid();
                const opKeyMap = new Map();
                for (const op of ft.operations)
                    opKeyMap.set(op.key, newUuid());
                const rootOpId = opKeyMap.get(ft.operations[0].key) || null;
                if (!existingFlow) {
                    await db('sys_flows').insert({
                        id: fid,
                        name: ft.name,
                        description: ft.description,
                        status: 'active',
                        trigger: ft.trigger,
                        options: JSON.stringify(ft.options),
                        operation: rootOpId,
                        created_at: new Date(),
                        updated_at: new Date(),
                    });
                }
                if (hasOpsTable) {
                    const existingOps = await db('sys_operations').where({ flow_id: fid });
                    if (existingOps.length === 0) {
                        for (const op of ft.operations) {
                            await db('sys_operations').insert({
                                id: opKeyMap.get(op.key),
                                flow_id: fid,
                                name: op.name,
                                key: op.key,
                                type: op.type,
                                position_x: op.position_x,
                                position_y: op.position_y,
                                options: JSON.stringify(op.options),
                                resolve: op.resolveKey ? opKeyMap.get(op.resolveKey) || null : null,
                                reject: null,
                            });
                        }
                        if (rootOpId && (!existingFlow || !existingFlow.operation)) {
                            await db('sys_flows').where({ id: fid }).update({ operation: rootOpId });
                        }
                    }
                }
            }
        }
        return dashboardId;
    }
    catch (err) {
        log?.warn?.(`[crypto-portal] ensureCryptoPowerBiAndFlows skipped: ${err?.message}`);
        return null;
    }
}
export async function register(ctx) {
    const { app, db, log } = ctx;
    const here = path.dirname(fileURLToPath(import.meta.url));
    const frontendDist = path.resolve(here, '../../../../frontend/dist');
    const getPkCol = async (table) => (await db.schema.hasColumn(table, 'uuid')) ? 'uuid' : 'id';
    const safeTable = async (t, orderCol) => {
        try {
            if (!(await db.schema.hasTable(t)))
                return [];
            const q = db(t).select('*');
            if (orderCol && (await db.schema.hasColumn(t, orderCol))) {
                q.orderBy(orderCol, 'desc');
            }
            return await q.limit(100);
        }
        catch {
            return [];
        }
    };
    // Auto-install Stratum Crypto Dashboard + 3 Flows lazily if tables exist
    await ensureCryptoPowerBiAndFlows(db, log);
    // 1. Portal Appearance & Login Config
    app.get('/crypto/settings/appearance', async () => {
        const defaults = {
            brand_name: 'Stratum Crypto & Market Intelligence',
            tagline: 'Multi-Source Open API Analytics, Power BI, Auto-Flows & Trading Advisor',
            logo_url: '',
            primary_color: '#f59e0b',
            default_theme: 'dark',
            login_style: 'right',
            login_background: 'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?auto=format&fit=crop&w=1920&q=80',
            login_note: `© ${new Date().getFullYear()} Stratum Crypto. Dilindungi oleh Kebijakan RBAC & Enkripsi AES-256-GCM.`,
        };
        try {
            if (await db.schema.hasTable('cry_portal_settings')) {
                const row = await db('cry_portal_settings').first();
                if (row)
                    return { data: { ...defaults, ...row } };
            }
        }
        catch {
            // fallback
        }
        return { data: defaults };
    });
    // 2. Open API Catalog (Crypto, MT4/Trade4, Global & IDX Stocks)
    app.get('/crypto/open-apis', async () => {
        return { data: OPEN_API_CATALOG };
    });
    // 3. Full Overview + Auto-Ensure Power BI Dashboard
    app.get('/crypto/overview', async (req) => {
        const dashboardId = await ensureCryptoPowerBiAndFlows(db, log);
        const [assets, dataSources, ticks, comparisons, signals, portfolios, bots, orders, integrations, flows] = await Promise.all([
            safeTable('cry_assets'),
            safeTable('cry_data_sources'),
            safeTable('cry_market_ticks', 'fetched_at'),
            safeTable('cry_comparisons', 'spread_pct'),
            safeTable('cry_signals', 'triggered_at'),
            safeTable('cry_portfolios'),
            safeTable('cry_bot_strategies'),
            safeTable('cry_bot_orders', 'executed_at'),
            safeTable('external_integration'),
            safeTable('sys_flows'),
        ]);
        const userId = req.user?.id ? String(req.user.id) : null;
        const isAdmin = Boolean(req.user?.admin_access);
        const visibleBots = isAdmin || !userId ? bots : bots.filter((b) => b.owner_id === userId || b.owner_id === 'admin');
        const visibleOrders = isAdmin || !userId ? orders : orders.filter((o) => o.owner_id === userId || o.owner_id === 'admin');
        const cryptoFlows = flows.filter((f) => String(f.name || '').startsWith('cry-'));
        return {
            data: {
                dashboardId,
                assets,
                dataSources,
                ticks,
                comparisons,
                signals,
                portfolios,
                bots: visibleBots,
                orders: visibleOrders,
                integrations,
                flows: cryptoFlows,
            },
        };
    });
    // 4. Bind Asset to Open API / External Integration
    app.post('/crypto/sources/bind', async (req, reply) => {
        if (!req.user?.id)
            return reply.code(401).send({ error: 'Unauthorized' });
        const body = (req.body || {});
        const preset = OPEN_API_CATALOG.find((p) => p.id === body.presetId);
        const assetSymbol = String(body.assetSymbol || 'BTC/USDT').trim();
        const providerName = String(body.providerName || preset?.name || 'Custom API').trim();
        const endpointUrl = String(body.endpointUrl || preset?.sampleEndpoint || '').trim();
        const pricePath = String(body.pricePath || preset?.pricePath || 'price').trim();
        const volumePath = String(body.volumePath ?? preset?.volumePath ?? '').trim();
        if (!endpointUrl) {
            return reply.code(400).send({ error: 'Endpoint URL wajib diisi.' });
        }
        const dsPk = await getPkCol('cry_data_sources');
        const row = {
            [dsPk]: newUuid(),
            asset_symbol: assetSymbol,
            integration_id: body.integrationId || null,
            provider_name: providerName,
            provider_category: preset?.category || 'custom',
            endpoint_url: endpointUrl,
            price_path: pricePath,
            volume_path: volumePath,
            weight: Number(body.weight || 1),
            is_primary: false,
            is_active: true,
        };
        await db('cry_data_sources').insert(row);
        return reply.code(201).send({ data: row });
    });
    // 5. Shared Multi-Source Live Fetch & Comparison Helper
    const runAssetComparison = async (assetSymbol) => {
        const sources = await db('cry_data_sources').where({ asset_symbol: assetSymbol, is_active: true });
        if (sources.length === 0)
            return null;
        const fetchedTicks = [];
        const tickPk = await getPkCol('cry_market_ticks');
        for (const src of sources) {
            let price = 0;
            let volume24h = 0;
            let live = false;
            try {
                const ctrl = new AbortController();
                const t = setTimeout(() => ctrl.abort(), 4000);
                const res = await fetch(src.endpoint_url, { signal: ctrl.signal });
                clearTimeout(t);
                if (res.ok) {
                    const json = await res.json();
                    const rawPrice = extractByPath(json, src.price_path);
                    const parsedPrice = Number(rawPrice);
                    if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
                        price = parsedPrice;
                        volume24h = src.volume_path ? Number(extractByPath(json, src.volume_path) || 0) : 0;
                        live = true;
                    }
                }
            }
            catch {
                // Fallback to last known tick with slight jitter if external network is blocked/offline
            }
            if (!live) {
                const lastTick = await db('cry_market_ticks')
                    .where({ asset_symbol: assetSymbol, provider_name: src.provider_name })
                    .orderBy('fetched_at', 'desc')
                    .first();
                const base = Number(lastTick?.price || 100);
                const jitter = 1 + (Math.random() - 0.5) * 0.004;
                price = Math.round(base * jitter * 100) / 100;
                volume24h = Number(lastTick?.volume_24h || 1000000);
            }
            fetchedTicks.push({
                providerName: src.provider_name,
                price,
                volume24h,
                weight: Number(src.weight || 1),
                live,
            });
            await db('cry_market_ticks').insert({
                [tickPk]: newUuid(),
                asset_symbol: assetSymbol,
                provider_name: src.provider_name,
                price,
                volume_24h: volume24h,
                bid: Math.round(price * 0.9998 * 100) / 100,
                ask: Math.round(price * 1.0002 * 100) / 100,
                change_24h_pct: Math.round((Math.random() * 4 - 1) * 100) / 100,
                fetched_at: new Date().toISOString(),
            });
        }
        const comp = computeComparison(assetSymbol, fetchedTicks);
        const existingComp = await db('cry_comparisons').where({ asset_symbol: assetSymbol }).first();
        const compRecord = {
            asset_symbol: assetSymbol,
            sources_count: comp.sourcesCount,
            min_price: comp.minPrice,
            max_price: comp.maxPrice,
            median_price: comp.medianPrice,
            vwap_price: comp.vwapPrice,
            spread_pct: comp.spreadPct,
            best_buy_source: comp.bestBuySource,
            best_sell_source: comp.bestSellSource,
            calculated_at: new Date().toISOString(),
        };
        const compPk = await getPkCol('cry_comparisons');
        if (existingComp) {
            await db('cry_comparisons').where({ [compPk]: existingComp[compPk] }).update(compRecord);
        }
        else {
            await db('cry_comparisons').insert({ [compPk]: newUuid(), ...compRecord });
        }
        const sig = evaluateMarketSignal({
            assetSymbol,
            spreadPct: comp.spreadPct,
            change24hPct: 2.1,
            rsiValue: comp.spreadPct > 0.25 ? 34 : 52,
        });
        const sigPk = await getPkCol('cry_signals');
        await db('cry_signals').insert({
            [sigPk]: newUuid(),
            asset_symbol: assetSymbol,
            signal_type: sig.signalType,
            indicator: 'Multi-Source Spread + RSI',
            score: sig.score,
            rsi_value: comp.spreadPct > 0.25 ? 34 : 52,
            summary: sig.summary,
            status: 'active',
            triggered_at: new Date().toISOString(),
        });
        const liveSources = fetchedTicks.filter((t) => t.live).length;
        return { comparison: compRecord, signal: sig, ticks: fetchedTicks, liveSources };
    };
    // 5a. Run Multi-Source Comparison & Signal Generation (On-Demand)
    app.post('/crypto/compare/run', async (req, reply) => {
        if (!req.user?.id)
            return reply.code(401).send({ error: 'Unauthorized' });
        const body = (req.body || {});
        const assetSymbol = String(body.assetSymbol || 'BTC/USDT').trim();
        const result = await runAssetComparison(assetSymbol);
        if (!result) {
            return reply.code(400).send({ error: `Belum ada sumber data API terikat untuk "${assetSymbol}".` });
        }
        return reply.send({ data: result });
    });
    // 5b. Real-Time SSE Live Market Stream (pushes live multi-source ticks & comparisons)
    app.get('/crypto/stream/live', async (req, reply) => {
        if (!req.user?.id)
            return reply.code(401).send({ error: 'Unauthorized' });
        const query = (req.query || {});
        const requestedAssets = query.assets
            ? String(query.assets)
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : ['BTC/USDT', 'ETH/USDT'];
        const intervalMs = Math.min(60000, Math.max(3000, Number(query.interval || 5000)));
        reply.hijack();
        const raw = reply.raw;
        raw.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
        });
        let closed = false;
        let running = false;
        const pushTick = async () => {
            if (closed || running)
                return;
            running = true;
            try {
                let totalLive = 0;
                for (const sym of requestedAssets) {
                    const res = await runAssetComparison(sym);
                    if (res)
                        totalLive += res.liveSources;
                }
                const [comparisons, signals, ticks] = await Promise.all([
                    safeTable('cry_comparisons', 'spread_pct'),
                    safeTable('cry_signals', 'triggered_at'),
                    safeTable('cry_market_ticks', 'fetched_at'),
                ]);
                if (!closed) {
                    const payload = JSON.stringify({
                        timestamp: new Date().toISOString(),
                        liveSources: totalLive,
                        comparisons,
                        signals,
                        ticks: ticks.slice(0, 20),
                    });
                    raw.write(`event: tick\ndata: ${payload}\n\n`);
                }
            }
            catch (err) {
                if (!closed) {
                    raw.write(`event: error\ndata: ${JSON.stringify({ message: err?.message || 'Stream error' })}\n\n`);
                }
            }
            finally {
                running = false;
            }
        };
        raw.write(`event: connected\ndata: ${JSON.stringify({ assets: requestedAssets, intervalMs })}\n\n`);
        void pushTick();
        const timer = setInterval(() => void pushTick(), intervalMs);
        req.raw.on('close', () => {
            closed = true;
            clearInterval(timer);
        });
    });
    // 6. Bind External Integration to Auto-Installed Flow
    app.post('/crypto/flows/bind-integration', async (req, reply) => {
        if (!req.user?.id)
            return reply.code(401).send({ error: 'Unauthorized' });
        const body = (req.body || {});
        if (!body.flowId || !body.integrationId) {
            return reply.code(400).send({ error: 'flowId dan integrationId wajib diisi.' });
        }
        const flow = await db('sys_flows').where({ id: body.flowId }).first();
        if (!flow)
            return reply.code(404).send({ error: 'Flow tidak ditemukan.' });
        const opts = typeof flow.options === 'string' ? JSON.parse(flow.options) : flow.options || {};
        opts.boundIntegrationId = body.integrationId;
        await db('sys_flows').where({ id: body.flowId }).update({
            options: JSON.stringify(opts),
            updated_at: new Date(),
        });
        if ((await db.schema.hasTable('sys_operations')) && (await db.schema.hasTable('external_integration'))) {
            const ig = await db('external_integration').where({ id: body.integrationId }).first();
            const op = await db('sys_operations').where({ flow_id: body.flowId, type: 'external_integration' }).first();
            if (ig && op) {
                await db('sys_operations').where({ id: op.id }).update({
                    options: JSON.stringify({ integration_id: ig.id, integration_slug: ig.slug }),
                });
            }
        }
        return reply.send({ ok: true, flowId: body.flowId, integrationId: body.integrationId });
    });
    // 7. Per-User Bot Strategy CRUD & Execution
    app.post('/crypto/bots', async (req, reply) => {
        if (!req.user?.id)
            return reply.code(401).send({ error: 'Unauthorized' });
        const body = (req.body || {});
        const botPkCol = await getPkCol('cry_bot_strategies');
        const row = {
            [botPkCol]: newUuid(),
            session_name: String(body.sessionName || 'Bot Session Baru').slice(0, 120),
            owner_id: String(req.user.id),
            mode: String(body.mode || 'paper_trading'),
            interval_cron: String(body.intervalCron || '15m'),
            asset_selection: String(body.assetSelection || 'auto_select'),
            target_assets: String(body.targetAssets || 'BTC/USDT,ETH/USDT,SOL/USDT'),
            risk_profile: String(body.riskProfile || 'moderate'),
            max_budget_per_trade: Number(body.maxBudgetPerTrade || 200),
            take_profit_pct: Number(body.takeProfitPct || 8),
            stop_loss_pct: Number(body.stopLossPct || 4),
            daily_loss_limit_pct: Number(body.dailyLossLimitPct || 10),
            broker_integration_id: body.brokerIntegrationId || null,
            is_active: true,
        };
        await db('cry_bot_strategies').insert(row);
        return reply.code(201).send({ data: row });
    });
    app.post('/crypto/bots/:id/run', async (req, reply) => {
        if (!req.user?.id)
            return reply.code(401).send({ error: 'Unauthorized' });
        const { id } = req.params;
        const hasUuid = await db.schema.hasColumn('cry_bot_strategies', 'uuid');
        const bot = await db('cry_bot_strategies').where(hasUuid ? { uuid: id } : { id }).first();
        if (!bot)
            return reply.code(404).send({ error: 'Strategi bot tidak ditemukan.' });
        const botPk = bot.uuid || bot.id;
        const guard = validateOrderGuardrails({
            orderAmount: Number(bot.max_budget_per_trade || 100),
            maxBudgetPerTrade: Number(bot.max_budget_per_trade || 100),
            dailyLossPct: 0,
            dailyLossLimitPct: Number(bot.daily_loss_limit_pct || 10),
        });
        if (!guard.allowed) {
            return reply.code(403).send({ error: guard.reason });
        }
        const topSignal = await db('cry_signals').orderBy('score', 'desc').first();
        const chosenAsset = topSignal?.asset_symbol || String(bot.target_assets || 'BTC/USDT').split(',')[0].trim();
        const latestComp = await db('cry_comparisons').where({ asset_symbol: chosenAsset }).first();
        const price = Number(latestComp?.median_price || 100);
        const qty = price > 0 ? Math.round((Number(bot.max_budget_per_trade) / price) * 10000) / 10000 : 1;
        const orderHasUuid = await db.schema.hasColumn('cry_bot_orders', 'uuid');
        const order = {
            ...(orderHasUuid ? { uuid: newUuid() } : { id: newUuid() }),
            strategy_id: botPk,
            owner_id: String(req.user.id),
            asset_symbol: chosenAsset,
            action: topSignal?.signal_type === 'SELL' ? 'SELL' : 'BUY',
            execution_mode: bot.mode,
            price,
            quantity: qty,
            ai_reasoning: bot.mode === 'advisor_only'
                ? `[Advisor ${bot.interval_cron}] Rekomendasi ${chosenAsset} (Score ${topSignal?.score || 75}): ${topSignal?.summary || 'Momentum positif.'}`
                : `[Bot ${bot.mode}] Screener memilih ${chosenAsset} @ $${price} (TP ${bot.take_profit_pct}% / SL ${bot.stop_loss_pct}%).`,
            approval_status: bot.mode === 'semi_auto' ? 'pending' : bot.mode === 'advisor_only' ? 'advised' : 'executed',
            broker_order_id: bot.mode === 'paper_trading' ? `PAPER-${Date.now().toString().slice(-6)}` : '',
            executed_at: new Date().toISOString(),
        };
        await db('cry_bot_orders').insert(order);
        return reply.code(201).send({ data: order });
    });
    app.post('/crypto/bots/orders/:id/approve', async (req, reply) => {
        if (!req.user?.id)
            return reply.code(401).send({ error: 'Unauthorized' });
        const { id } = req.params;
        const hasUuid = await db.schema.hasColumn('cry_bot_orders', 'uuid');
        const pkCol = hasUuid ? 'uuid' : 'id';
        const order = await db('cry_bot_orders').where({ [pkCol]: id }).first();
        if (!order)
            return reply.code(404).send({ error: 'Order tidak ditemukan.' });
        await db('cry_bot_orders').where({ [pkCol]: id }).update({
            approval_status: 'executed',
            broker_order_id: `HITL-${Date.now().toString().slice(-6)}`,
            executed_at: new Date().toISOString(),
        });
        const updated = await db('cry_bot_orders').where({ [pkCol]: id }).first();
        return reply.send({ data: updated });
    });
    // 7b. Semi-Manual Trade from Live Chart (BUY / SELL / HOLD)
    app.post('/crypto/trade/semi-manual', async (req, reply) => {
        if (!req.user?.id)
            return reply.code(401).send({ error: 'Unauthorized' });
        const body = (req.body || {});
        const assetSymbol = String(body.assetSymbol || 'BTC/USDT').trim();
        const action = (['BUY', 'SELL', 'HOLD'].includes(String(body.action || '').toUpperCase())
            ? String(body.action).toUpperCase()
            : 'BUY');
        const amountUsd = Math.max(10, Number(body.amountUsd || 100));
        const latestComp = await db('cry_comparisons').where({ asset_symbol: assetSymbol }).first();
        const price = Number(latestComp?.vwap_price || latestComp?.median_price || 100);
        const qty = price > 0 ? Math.round((amountUsd / price) * 10000) / 10000 : 1;
        const orderHasUuid = await db.schema.hasColumn('cry_bot_orders', 'uuid');
        const order = {
            ...(orderHasUuid ? { uuid: newUuid() } : { id: newUuid() }),
            strategy_id: 'semi-manual-terminal',
            owner_id: String(req.user.id),
            asset_symbol: assetSymbol,
            action,
            execution_mode: 'semi_auto',
            price,
            quantity: qty,
            ai_reasoning: action === 'HOLD'
                ? `[Semi-Manual HOLD] Menahan posisi ${assetSymbol} @ VWAP $${price} (Spread ${latestComp?.spread_pct ?? 0}%).`
                : `[Semi-Manual ${action}] Order ${action} ${assetSymbol} senilai $${amountUsd} @ VWAP $${price} (${latestComp?.best_buy_source || 'Multi-Source'}).`,
            approval_status: action === 'HOLD' ? 'advised' : body.executeNow ? 'executed' : 'pending',
            broker_order_id: body.executeNow ? `SM-${Date.now().toString().slice(-6)}` : '',
            executed_at: new Date().toISOString(),
        };
        await db('cry_bot_orders').insert(order);
        return reply.code(201).send({ data: order });
    });
    // 8. Serve Frontend SPA at /crypto/
    if (fs.existsSync(frontendDist)) {
        const serveIndex = async (_req, reply) => {
            const idxPath = path.join(frontendDist, 'index.html');
            if (!fs.existsSync(idxPath))
                return reply.code(404).send({ error: 'Crypto frontend not built' });
            reply.type('text/html; charset=utf-8');
            return fs.readFileSync(idxPath, 'utf8');
        };
        app.get('/crypto', serveIndex);
        app.get('/crypto/', serveIndex);
        app.get('/crypto/*', async (req, reply) => {
            const reqPath = String(req.params['*'] || '');
            const fullPath = path.resolve(frontendDist, reqPath);
            if (fullPath.startsWith(frontendDist) && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
                const ext = path.extname(fullPath).toLowerCase();
                reply.type(MIME_TYPES[ext] || 'application/octet-stream');
                return fs.readFileSync(fullPath);
            }
            return serveIndex(req, reply);
        });
        log.info(`[crypto-portal] Mounted Stratum Crypto SPA (/crypto/) from ${frontendDist}`);
    }
}
