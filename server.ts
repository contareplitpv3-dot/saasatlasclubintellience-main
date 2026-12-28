import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  BASE_ASSETS_CATALOG,
  DEFAULT_SETTINGS,
  INITIAL_REPORTS,
  INITIAL_SIGNALS,
  INITIAL_TICKETS,
} from './src/data/seed.ts';
import type {
  AssetAIAnalysis,
  AssetDetailResponse,
  AssetHistoryPoint,
  DailyReport,
  FearGreedIndex,
  GroundedSource,
  LiveOrderBook,
  LiveOrderBookLevel,
  MarketAsset,
  MarketNewsItem,
  RealTechnicals,
  SignalDirection,
  SupportTicket,
  TicketCategory,
  TicketMessage,
  TicketStatus,
  TradeSignal,
  WorkspaceSettings,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared Gemini client (server-side only)
const geminiApiKey = process.env.GEMINI_API_KEY;
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// --- Persistent JSON Store ---
type StoreData = {
  signals: TradeSignal[];
  reports: DailyReport[];
  tickets: SupportTicket[];
  settings: WorkspaceSettings;
};

const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'atlas_store.json');

function loadStore(): StoreData {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      return {
        signals: Array.isArray(parsed.signals) && parsed.signals.length > 0 ? parsed.signals : INITIAL_SIGNALS,
        reports: Array.isArray(parsed.reports) && parsed.reports.length > 0 ? parsed.reports : INITIAL_REPORTS,
        tickets: Array.isArray(parsed.tickets) && parsed.tickets.length > 0 ? parsed.tickets : INITIAL_TICKETS,
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
      };
    }
  } catch (err) {
    console.warn('[Store] Failed reading store file, starting with seed data:', err);
  }
  return {
    signals: [...INITIAL_SIGNALS],
    reports: [...INITIAL_REPORTS],
    tickets: [...INITIAL_TICKETS],
    settings: { ...DEFAULT_SETTINGS },
  };
}

let store: StoreData = loadStore();
// Ensure legacy Brazilian USD/BRL signal is replaced with international USD/JPY
if (store.signals.some((s) => s.symbol === 'USD/BRL')) {
  const jpyReplacement = INITIAL_SIGNALS.find((s) => s.symbol === 'USD/JPY');
  store.signals = store.signals
    .filter((s) => s.symbol !== 'USD/BRL')
    .concat(jpyReplacement && !store.signals.some((s) => s.symbol === 'USD/JPY') ? [jpyReplacement] : []);
  saveStore();
}
// Remove legacy non-live seed report once real live-generated briefings exist
if (store.reports.some((r) => r.isLiveGenerated) && store.reports.some((r) => r.id === 'rep-initial-01')) {
  store.reports = store.reports.filter((r) => r.id !== 'rep-initial-01');
  saveStore();
}
let signalsSyncedToLive = false;
const customAssets = new Map<string, MarketAsset>();

// Real-time SSE client registry + caches
const quoteStreamClients = new Set<express.Response>();
const orderBookCache = new Map<string, { data: LiveOrderBook; fetchedAt: number }>();
const analysisCache = new Map<string, { data: AssetAIAnalysis; fetchedAt: number }>();
let lastGeckoFetchAt = 0;
let lastErApiFetchAt = 0;
let lastTvFetchAt = 0;
let lastFngFetchAt = 0;
let fearGreedCache: FearGreedIndex | null = null;
let tvCache = new Map<string, { technicals: RealTechnicals; fundamentals?: Partial<NonNullable<MarketAsset['fundamentals']>>; change24hPct?: number; price?: number }>();
let quotesInFlight: Promise<{ assets: MarketAsset[]; liveCount: number; fetchedAt: string; fearGreed?: FearGreedIndex | null }> | null = null;
let dailyReportInFlight: Promise<DailyReport | null> | null = null;
let lastReportFailureAt = 0;

// --- Real Institutional Intelligence Feeds (TradingView Scanner + Wall St. Analysts + Fear & Greed) ---
const TV_AMERICA_MAP: Record<string, string> = {
  NVDA: 'NASDAQ:NVDA',
  MSFT: 'NASDAQ:MSFT',
  AAPL: 'NASDAQ:AAPL',
  AMZN: 'NASDAQ:AMZN',
  GOOGL: 'NASDAQ:GOOGL',
  META: 'NASDAQ:META',
  AVGO: 'NASDAQ:AVGO',
  TSLA: 'NASDAQ:TSLA',
  AMD: 'NASDAQ:AMD',
  NFLX: 'NASDAQ:NFLX',
  JPM: 'NYSE:JPM',
  LLY: 'NYSE:LLY',
  V: 'NYSE:V',
  XOM: 'NYSE:XOM',
  SPY: 'AMEX:SPY',
  QQQ: 'NASDAQ:QQQ',
  GLD: 'AMEX:GLD',
  TLT: 'NASDAQ:TLT',
};
const TV_CRYPTO_MAP: Record<string, string> = {
  'BTC/USD': 'COINBASE:BTCUSD',
  'ETH/USD': 'COINBASE:ETHUSD',
  'SOL/USD': 'COINBASE:SOLUSD',
  'BNB/USD': 'BINANCE:BNBUSDT',
  'XRP/USD': 'COINBASE:XRPUSD',
  'LINK/USD': 'COINBASE:LINKUSD',
  'AVAX/USD': 'COINBASE:AVAXUSD',
  'ADA/USD': 'COINBASE:ADAUSD',
  'DOGE/USD': 'COINBASE:DOGEUSD',
  'SUI/USD': 'COINBASE:SUIUSD',
};
const TV_FOREX_MAP: Record<string, string> = {
  'EUR/USD': 'FX_IDC:EURUSD',
  'GBP/USD': 'FX_IDC:GBPUSD',
  'USD/JPY': 'FX_IDC:USDJPY',
  'USD/CHF': 'FX_IDC:USDCHF',
  'AUD/USD': 'FX_IDC:AUDUSD',
  'USD/CAD': 'FX_IDC:USDCAD',
  'NZD/USD': 'FX_IDC:NZDUSD',
  'EUR/GBP': 'FX_IDC:EURGBP',
};
const TV_GLOBAL_MAP: Record<string, string> = {
  'XAU/USD': 'TVC:GOLD',
  'XAG/USD': 'TVC:SILVER',
  'WTI/USD': 'TVC:USOIL',
  'BRENT/USD': 'TVC:UKOIL',
  'NG/USD': 'NYMEX:NG1!',
  'S&P 500': 'SP:SPX',
  NASDAQ: 'NASDAQ:NDX',
  'DOW JONES': 'DJ:DJI',
  DAX: 'XETR:DAX',
};

const TV_COMMON_COLS = [
  'name', 'close', 'change', 'Recommend.All', 'Recommend.MA', 'Recommend.Other',
  'RSI', 'MACD.macd', 'MACD.signal', 'ADX',
  'EMA10', 'EMA20', 'EMA30', 'EMA50', 'EMA100', 'EMA200',
  'SMA10', 'SMA20', 'SMA30', 'SMA50', 'SMA100', 'SMA200',
  'Stoch.K', 'CCI20', 'Mom', 'AO', 'W.R', 'UO',
];
const TV_EQUITY_EXTRA_COLS = [
  'price_target_average', 'price_target_high', 'price_target_low',
  'recommendation_mark', 'recommendation_buy', 'recommendation_over',
  'recommendation_hold', 'recommendation_under', 'recommendation_sell',
  'price_earnings_ttm', 'market_cap_basic', 'dividend_yield_recent', 'sector',
];

function formatMarketCap(cap: number | null | undefined): string | undefined {
  if (typeof cap !== 'number' || !Number.isFinite(cap) || cap <= 0) return undefined;
  if (cap >= 1e12) return `US$ ${(cap / 1e12).toFixed(2)}T`;
  if (cap >= 1e9) return `US$ ${(cap / 1e9).toFixed(1)}B`;
  if (cap >= 1e6) return `US$ ${(cap / 1e6).toFixed(0)}M`;
  return undefined;
}

function parseTvRow(
  row: Array<number | string | null>,
  hasEquityExtras: boolean,
  logoId?: string | null
): {
  technicals: RealTechnicals;
  fundamentals?: Partial<NonNullable<MarketAsset['fundamentals']>>;
  price?: number;
  change24hPct?: number;
  logoUrl?: string;
} | null {
  const num = (i: number): number | null => {
    const v = row[i];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  const close = num(1);
  if (close === null || close <= 0) return null;
  const change24hPct = num(2) ?? undefined;
  const recommendAll = num(3) ?? 0;
  const recommendMa = num(4) ?? 0;
  const recommendOsc = num(5) ?? 0;
  const rsi = num(6);
  const macd = num(7);
  const macdSignal = num(8);
  const adx = num(9);
  const ema50 = num(13);
  const sma200 = num(21);

  // Tally exact signals across 12 Moving Averages (indices 10..21) + 8 Oscillators
  let buyCount = 0;
  let neutralCount = 0;
  let sellCount = 0;

  for (let i = 10; i <= 21; i++) {
    const ma = num(i);
    if (ma === null) continue;
    if (ma < close * 0.999) buyCount += 1;
    else if (ma > close * 1.001) sellCount += 1;
    else neutralCount += 1;
  }

  // Oscillators: RSI, MACD, Stoch.K(22), CCI20(23), Mom(24), AO(25), W.R(26), UO(27)
  if (rsi !== null) {
    if (rsi < 35) buyCount += 1;
    else if (rsi > 65) sellCount += 1;
    else neutralCount += 1;
  }
  if (macd !== null && macdSignal !== null) {
    if (macd > macdSignal) buyCount += 1;
    else if (macd < macdSignal) sellCount += 1;
    else neutralCount += 1;
  }
  const stochK = num(22);
  if (stochK !== null) {
    if (stochK < 25) buyCount += 1;
    else if (stochK > 75) sellCount += 1;
    else neutralCount += 1;
  }
  const cci = num(23);
  if (cci !== null) {
    if (cci < -100) buyCount += 1;
    else if (cci > 100) sellCount += 1;
    else neutralCount += 1;
  }
  const mom = num(24);
  if (mom !== null) {
    if (mom > 0) buyCount += 1;
    else if (mom < 0) sellCount += 1;
    else neutralCount += 1;
  }
  const ao = num(25);
  if (ao !== null) {
    if (ao > 0) buyCount += 1;
    else if (ao < 0) sellCount += 1;
    else neutralCount += 1;
  }
  const wr = num(26);
  if (wr !== null) {
    if (wr < -80) buyCount += 1;
    else if (wr > -20) sellCount += 1;
    else neutralCount += 1;
  }
  const uo = num(27);
  if (uo !== null) {
    if (uo < 30) buyCount += 1;
    else if (uo > 70) sellCount += 1;
    else neutralCount += 1;
  }

  let analystBuy: number | undefined;
  let analystHold: number | undefined;
  let analystSell: number | undefined;
  let analystTotal: number | undefined;
  let targetMeanPrice: number | undefined;
  let targetHighPrice: number | undefined;
  let targetLowPrice: number | undefined;
  let recommendationMark: number | undefined;
  let fundamentals: Partial<NonNullable<MarketAsset['fundamentals']>> | undefined;

  if (hasEquityExtras) {
    targetMeanPrice = num(28) ?? undefined;
    targetHighPrice = num(29) ?? undefined;
    targetLowPrice = num(30) ?? undefined;
    recommendationMark = num(31) ?? undefined;
    const rBuy = num(32) ?? 0;
    const rOver = num(33) ?? 0;
    const rHold = num(34) ?? 0;
    const rUnder = num(35) ?? 0;
    const rSell = num(36) ?? 0;
    const totalAn = rBuy + rOver + rHold + rUnder + rSell;
    if (totalAn > 0) {
      analystBuy = rBuy + rOver;
      analystHold = rHold;
      analystSell = rUnder + rSell;
      analystTotal = totalAn;
    }
    const pe = num(37);
    const mcap = num(38);
    const divY = num(39);
    const sector = typeof row[40] === 'string' && row[40].trim() ? row[40].trim() : undefined;
    fundamentals = {
      ...(formatMarketCap(mcap) ? { marketCap: formatMarketCap(mcap) } : {}),
      ...(pe !== null && pe > 0 ? { peRatio: `${pe.toFixed(1)}x` } : {}),
      ...(divY !== null && divY > 0 ? { dividendYield: `${divY.toFixed(2)}%` } : {}),
      ...(sector ? { sector } : {}),
    };
  }

  const cleanLogoId = typeof logoId === 'string' && logoId.trim() ? logoId.trim() : '';
  const logoUrl = cleanLogoId
    ? `https://s3-symbol-logo.tradingview.com/${cleanLogoId}--big.svg`
    : undefined;
  const consensusKind: 'analistas' | 'tecnico' = analystTotal && analystTotal > 0 ? 'analistas' : 'tecnico';
  return {
    price: close,
    change24hPct,
    logoUrl,
    fundamentals,
    technicals: {
      source: consensusKind === 'analistas' ? 'TradingView + Wall St.' : 'TradingView Scanner',
      consensusKind,
      recommendAll: Number(recommendAll.toFixed(3)),
      recommendMa: Number(recommendMa.toFixed(3)),
      recommendOsc: Number(recommendOsc.toFixed(3)),
      buyCount,
      neutralCount,
      sellCount,
      rsi: rsi !== null ? Number(rsi.toFixed(1)) : null,
      adx: adx !== null ? Number(adx.toFixed(1)) : null,
      macd: macd !== null ? Number(macd.toFixed(4)) : null,
      macdSignal: macdSignal !== null ? Number(macdSignal.toFixed(4)) : null,
      sma200: sma200 !== null ? Number(sma200.toFixed(close < 10 ? 4 : 2)) : null,
      ema50: ema50 !== null ? Number(ema50.toFixed(close < 10 ? 4 : 2)) : null,
      analystBuy,
      analystHold,
      analystSell,
      analystTotal,
      targetMeanPrice,
      targetHighPrice,
      targetLowPrice,
      recommendationMark,
    },
  };
}

async function scanTradingView(
  market: 'america' | 'crypto' | 'forex' | 'global',
  tickerMap: Record<string, string>,
  equityExtras = false
): Promise<Map<string, NonNullable<ReturnType<typeof parseTvRow>>>> {
  const out = new Map<string, NonNullable<ReturnType<typeof parseTvRow>>>();
  const tickers = Object.values(tickerMap);
  if (tickers.length === 0) return out;
  const reverse = new Map<string, string>();
  for (const [sym, tvSym] of Object.entries(tickerMap)) reverse.set(tvSym, sym);
  const baseCols = equityExtras ? [...TV_COMMON_COLS, ...TV_EQUITY_EXTRA_COLS] : TV_COMMON_COLS;
  const logoIdx = baseCols.length;
  const columns = [...baseCols, 'logoid'];
  try {
    const res = await fetch(`https://scanner.tradingview.com/${market}/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
      body: JSON.stringify({ symbols: { tickers, query: { types: [] } }, columns }),
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return out;
    const json = (await res.json()) as { data?: Array<{ s: string; d: Array<number | string | null> }> };
    for (const item of json.data || []) {
      const sym = reverse.get(item.s);
      if (!sym || !Array.isArray(item.d)) continue;
      const logoRaw = typeof item.d[logoIdx] === 'string' ? (item.d[logoIdx] as string) : null;
      const parsed = parseTvRow(item.d, equityExtras, logoRaw);
      if (parsed) out.set(sym, parsed);
    }
  } catch {
    // Non-fatal; callers fall back cleanly to cached snapshot
  }
  return out;
}

async function refreshTradingViewCache(force = false): Promise<void> {
  const now = Date.now();
  if (!force && lastTvFetchAt > 0 && now - lastTvFetchAt < 45_000 && tvCache.size > 0) return;
  const [america, crypto, forex, global] = await Promise.all([
    scanTradingView('america', TV_AMERICA_MAP, true),
    scanTradingView('crypto', TV_CRYPTO_MAP, false),
    scanTradingView('forex', TV_FOREX_MAP, false),
    scanTradingView('global', TV_GLOBAL_MAP, false),
  ]);
  const next = new Map(tvCache);
  for (const m of [america, crypto, forex, global]) {
    for (const [k, v] of m.entries()) next.set(k, v);
  }
  if (next.size > 0) {
    tvCache = next;
    lastTvFetchAt = Date.now();
  }
}

async function fetchTradingViewSingle(
  symbol: string,
  assetClass: MarketAsset['assetClass']
): Promise<NonNullable<ReturnType<typeof parseTvRow>> | null> {
  const clean = symbol.toUpperCase();
  if (assetClass === 'Criptomoedas') {
    const base = clean.split('/')[0];
    const candidates = [`COINBASE:${base}USD`, `BINANCE:${base}USDT`, `KUCOIN:${base}USDT`];
    for (const tk of candidates) {
      const m = await scanTradingView('crypto', { [clean]: tk }, false);
      if (m.has(clean)) return m.get(clean)!;
    }
    return null;
  }
  if (assetClass === 'Forex & Moedas') {
    const pair = clean.replace('/', '');
    const m = await scanTradingView('forex', { [clean]: `FX_IDC:${pair}` }, false);
    return m.get(clean) ?? null;
  }
  if (assetClass === 'Ações EUA' || assetClass === 'ETFs') {
    const candidates = [`NASDAQ:${clean}`, `NYSE:${clean}`, `AMEX:${clean}`];
    for (const tk of candidates) {
      const m = await scanTradingView('america', { [clean]: tk }, true);
      if (m.has(clean)) return m.get(clean)!;
    }
    return null;
  }
  return null;
}

function applyRealIntelligence(
  asset: MarketAsset,
  tv: NonNullable<ReturnType<typeof parseTvRow>> | undefined
): MarketAsset {
  if (!tv) return asset;
  const t = tv.technicals;
  let score: number;
  let agreeing: number;
  let neutral: number;
  let diverging: number;
  let potentialPct: number | undefined = asset.potentialPct;

  if (t.consensusKind === 'analistas' && t.analystTotal && t.analystTotal > 0) {
    const buy = t.analystBuy ?? 0;
    const hold = t.analystHold ?? 0;
    const sell = t.analystSell ?? 0;
    const analystScore = ((buy + hold * 0.5) / t.analystTotal) * 100;
    const techScore = ((t.recommendAll + 1) / 2) * 100;
    score = Math.round(analystScore * 0.65 + techScore * 0.35);
    agreeing = buy;
    neutral = hold;
    diverging = sell;
    if (typeof t.targetMeanPrice === 'number' && t.targetMeanPrice > 0 && asset.price > 0) {
      potentialPct = Number((((t.targetMeanPrice - asset.price) / asset.price) * 100).toFixed(2));
    } else {
      potentialPct = undefined;
    }
  } else {
    const techTotal = Math.max(1, t.buyCount + t.neutralCount + t.sellCount);
    const ratioScore = ((t.buyCount + t.neutralCount * 0.5) / techTotal) * 100;
    const recScore = ((t.recommendAll + 1) / 2) * 100;
    score = Math.round(ratioScore * 0.5 + recScore * 0.5);
    agreeing = t.buyCount;
    neutral = t.neutralCount;
    diverging = t.sellCount;
    potentialPct = undefined;
  }

  score = Math.min(97, Math.max(8, score));
  const consensusBias: SignalDirection =
    score >= 58 ? 'COMPRA' : score <= 42 ? 'VENDA' : 'NEUTRO';

  const mergedFundamentals = tv.fundamentals
    ? { ...(asset.fundamentals || {}), ...tv.fundamentals }
    : asset.fundamentals;

  const shouldUseTvLogo =
    Boolean(tv.logoUrl) &&
    asset.assetClass !== 'Criptomoedas' &&
    !asset.fxFlags &&
    asset.symbol !== 'GLD';
  const nextLogoUrl = shouldUseTvLogo ? tv.logoUrl : asset.logoUrl;
  const nextLogoFallback =
    shouldUseTvLogo && asset.logoUrl && asset.logoUrl !== tv.logoUrl
      ? asset.logoUrl
      : asset.logoFallbackUrl;

  return {
    ...asset,
    logoUrl: nextLogoUrl,
    logoFallbackUrl: nextLogoFallback,
    consensusScore: score,
    consensusBias,
    sourcesAgreeing: agreeing,
    sourcesNeutral: neutral,
    sourcesDiverging: diverging,
    potentialPct,
    technicals: t,
    fundamentals: mergedFundamentals,
  };
}

async function fetchFearGreedIndex(): Promise<FearGreedIndex | null> {
  const now = Date.now();
  if (fearGreedCache && now - lastFngFetchAt < 10 * 60_000) return fearGreedCache;
  const data = await safeFetchJson<{
    data?: Array<{ value?: string; value_classification?: string; timestamp?: string }>;
  }>('https://api.alternative.me/fng/?limit=1', 4000);
  const row = data?.data?.[0];
  const val = Number(row?.value);
  if (!Number.isFinite(val)) return fearGreedCache;
  const cls = String(row?.value_classification || 'Neutral');
  const mapPt: Record<string, string> = {
    'Extreme Fear': 'Medo Extremo',
    Fear: 'Medo',
    Neutral: 'Neutro',
    Greed: 'Ganância',
    'Extreme Greed': 'Ganância Extrema',
  };
  fearGreedCache = {
    value: val,
    classification: cls,
    classificationPt: mapPt[cls] || cls,
    updatedAt: new Date().toISOString(),
  };
  lastFngFetchAt = now;
  return fearGreedCache;
}

function broadcastSse(eventName: string, payload: unknown): void {
  if (quoteStreamClients.size === 0) return;
  const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of quoteStreamClients) {
    try {
      if (!client.writableEnded) {
        client.write(serialized);
      } else {
        quoteStreamClients.delete(client);
      }
    } catch {
      quoteStreamClients.delete(client);
    }
  }
}

async function fetchLiveOrderBook(symbol: string): Promise<LiveOrderBook | null> {
  const asset = findAnyAsset(symbol);
  const upperSymbol = symbol.toUpperCase();
  const isCrypto = Boolean(
    asset?.coinGeckoId ||
      COINGECKO_MAP[upperSymbol] ||
      (asset?.assetClass === 'Criptomoedas' && upperSymbol.includes('/USD'))
  );
  if (!isCrypto) return null;

  const base = upperSymbol.split('/')[0].replace(/[^A-Z0-9]/g, '');
  if (!base) return null;

  const cached = orderBookCache.get(upperSymbol);
  if (cached && Date.now() - cached.fetchedAt < 2000) {
    return cached.data;
  }

  const [coinbaseRes, kucoinRes] = await Promise.allSettled([
    safeFetchJson<{ bids?: Array<[string, string, number]>; asks?: Array<[string, string, number]> }>(
      `https://api.exchange.coinbase.com/products/${base}-USD/book?level=2`,
      3500
    ),
    safeFetchJson<{
      code?: string;
      data?: { bids?: Array<[string, string]>; asks?: Array<[string, string]> };
    }>(
      `https://api.kucoin.com/api/v1/market/orderbook/level2_20?symbol=${base}-USDT`,
      3500
    ),
  ]);

  const cbBidsList: LiveOrderBookLevel[] = [];
  const cbAsksList: LiveOrderBookLevel[] = [];
  const kcBidsList: LiveOrderBookLevel[] = [];
  const kcAsksList: LiveOrderBookLevel[] = [];
  const exchanges: string[] = [];

  if (coinbaseRes.status === 'fulfilled' && coinbaseRes.value) {
    const cbBids = Array.isArray(coinbaseRes.value.bids) ? coinbaseRes.value.bids.slice(0, 20) : [];
    const cbAsks = Array.isArray(coinbaseRes.value.asks) ? coinbaseRes.value.asks.slice(0, 20) : [];
    for (const row of cbBids) {
      const price = Number(row[0]);
      const qty = Number(row[1]);
      if (Number.isFinite(price) && price > 0 && Number.isFinite(qty) && qty > 0) {
        cbBidsList.push({ price, qty, totalUsd: price * qty, exchange: 'Coinbase' });
      }
    }
    for (const row of cbAsks) {
      const price = Number(row[0]);
      const qty = Number(row[1]);
      if (Number.isFinite(price) && price > 0 && Number.isFinite(qty) && qty > 0) {
        cbAsksList.push({ price, qty, totalUsd: price * qty, exchange: 'Coinbase' });
      }
    }
    if (cbBidsList.length > 0 && cbAsksList.length > 0) exchanges.push('Coinbase');
  }

  if (kucoinRes.status === 'fulfilled' && kucoinRes.value?.data) {
    const kcBids = Array.isArray(kucoinRes.value.data.bids) ? kucoinRes.value.data.bids.slice(0, 20) : [];
    const kcAsks = Array.isArray(kucoinRes.value.data.asks) ? kucoinRes.value.data.asks.slice(0, 20) : [];
    for (const row of kcBids) {
      const price = Number(row[0]);
      const qty = Number(row[1]);
      if (Number.isFinite(price) && price > 0 && Number.isFinite(qty) && qty > 0) {
        kcBidsList.push({ price, qty, totalUsd: price * qty, exchange: 'KuCoin' });
      }
    }
    for (const row of kcAsks) {
      const price = Number(row[0]);
      const qty = Number(row[1]);
      if (Number.isFinite(price) && price > 0 && Number.isFinite(qty) && qty > 0) {
        kcAsksList.push({ price, qty, totalUsd: price * qty, exchange: 'KuCoin' });
      }
    }
    if (kcBidsList.length > 0 && kcAsksList.length > 0) exchanges.push('KuCoin');
  }

  // Keep price ladder strictly uncrossed (Coinbase USD primary, KuCoin USDT fallback)
  // because mixing USD and USDT books causes synthetic crossed spreads.
  const hasCb = cbBidsList.length > 0 && cbAsksList.length > 0;
  const hasKc = kcBidsList.length > 0 && kcAsksList.length > 0;
  if (!hasCb && !hasKc) {
    return cached?.data ?? null;
  }

  const primaryBids = (hasCb ? cbBidsList : kcBidsList).sort((a, b) => b.price - a.price);
  const primaryAsks = (hasCb ? cbAsksList : kcAsksList).sort((a, b) => a.price - b.price);

  // Aggregate real USD/USDT top-20 depth pressure across all responding exchanges
  const bidVolume =
    cbBidsList.reduce((acc, lvl) => acc + lvl.totalUsd, 0) +
    kcBidsList.reduce((acc, lvl) => acc + lvl.totalUsd, 0);
  const askVolume =
    cbAsksList.reduce((acc, lvl) => acc + lvl.totalUsd, 0) +
    kcAsksList.reduce((acc, lvl) => acc + lvl.totalUsd, 0);
  const totalVol = bidVolume + askVolume;
  const buyPressurePct = totalVol > 0 ? Math.min(92, Math.max(8, Math.round((bidVolume / totalVol) * 100))) : 50;

  const bestBid = primaryBids[0].price;
  const bestAsk = primaryAsks[0].price;
  const spread = Math.max(0, bestAsk - bestBid);
  const mid = (bestAsk + bestBid) / 2;
  const spreadPct = mid > 0 ? (spread / mid) * 100 : 0;

  const book: LiveOrderBook = {
    symbol: asset?.symbol || upperSymbol,
    bidVolume,
    askVolume,
    buyPressurePct,
    spread,
    spreadPct,
    exchanges,
    topBids: primaryBids.slice(0, 8),
    topAsks: primaryAsks.slice(0, 8),
    updatedAt: new Date().toISOString(),
    isRealExchangeBook: true,
  };

  orderBookCache.set(upperSymbol, { data: book, fetchedAt: Date.now() });
  return book;
}

function saveStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.warn('[Store] Unable to persist store to disk:', err);
  }
}

// --- Real-Time Market Feed Engine (45 International Assets) ---
const COINGECKO_MAP: Record<string, string> = {};
const YAHOO_MAP: Record<string, string> = {};
for (const a of BASE_ASSETS_CATALOG) {
  if (a.coinGeckoId) COINGECKO_MAP[a.symbol] = a.coinGeckoId;
  if (a.yahooSymbol) YAHOO_MAP[a.symbol] = a.yahooSymbol;
}

const FX_PAIRS = ['EUR/USD', 'GBP/USD', 'USD/JPY', 'USD/CHF', 'AUD/USD', 'USD/CAD', 'NZD/USD', 'EUR/GBP'];

let quotesCache: { assets: MarketAsset[]; fetchedAt: number; liveCount: number } = {
  assets: BASE_ASSETS_CATALOG.map((item) => ({
    ...item,
    updatedAt: new Date().toISOString(),
  })),
  fetchedAt: 0,
  liveCount: 0,
};

function findAnyAsset(symbol: string): MarketAsset | undefined {
  return (
    quotesCache.assets.find((a) => a.symbol.toUpperCase() === symbol.toUpperCase()) ||
    customAssets.get(symbol.toUpperCase())
  );
}

async function safeFetchJson<T>(url: string, timeoutMs = 4800): Promise<T | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AtlasClubIntelligence/1.0)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchYahooChart(ySymbol: string, range = '5d', interval = '1h') {
  return safeFetchJson<{
    chart?: {
      result?: Array<{
        timestamp?: number[];
        meta?: {
          symbol?: string;
          shortName?: string;
          longName?: string;
          currency?: string;
          regularMarketPrice?: number;
          chartPreviousClose?: number;
          previousClose?: number;
          regularMarketDayHigh?: number;
          regularMarketDayLow?: number;
          regularMarketVolume?: number;
          instrumentType?: string;
        };
        indicators?: {
          quote?: Array<{ close?: Array<number | null>; volume?: Array<number | null> }>;
        };
      }>;
    };
  }>(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ySymbol)}?range=${range}&interval=${interval}`
  );
}

function calcFxRate(symbol: string, rates: Record<string, number>): number | null {
  switch (symbol) {
    case 'EUR/USD':
      return rates.EUR ? 1 / rates.EUR : null;
    case 'GBP/USD':
      return rates.GBP ? 1 / rates.GBP : null;
    case 'USD/JPY':
      return rates.JPY ?? null;
    case 'USD/CHF':
      return rates.CHF ?? null;
    case 'AUD/USD':
      return rates.AUD ? 1 / rates.AUD : null;
    case 'USD/CAD':
      return rates.CAD ?? null;
    case 'NZD/USD':
      return rates.NZD ? 1 / rates.NZD : null;
    case 'EUR/GBP':
      return rates.EUR && rates.GBP ? rates.GBP / rates.EUR : null;
    default:
      return null;
  }
}

async function refreshMarketQuotes(force = false, liveTick = false): Promise<{
  assets: MarketAsset[];
  liveCount: number;
  fetchedAt: string;
  fearGreed?: FearGreedIndex | null;
}> {
  const now = Date.now();
  const ttl = liveTick ? 11_000 : 45_000;
  if (!force && now - quotesCache.fetchedAt < ttl && quotesCache.fetchedAt > 0) {
    return {
      assets: quotesCache.assets,
      liveCount: quotesCache.liveCount,
      fetchedAt: new Date(quotesCache.fetchedAt).toISOString(),
      fearGreed: fearGreedCache,
    };
  }

  if (quotesInFlight) return quotesInFlight;

  quotesInFlight = (async () => {
    const prevBySymbol = new Map(quotesCache.assets.map((a) => [a.symbol, a]));
    const updatedIso = new Date().toISOString();
    let liveCount = 0;

    // 1. CoinGecko /coins/markets (throttled to max 1 call per 45s to avoid free-tier throttling)
    const shouldFetchGecko = lastGeckoFetchAt === 0 || now - lastGeckoFetchAt >= 45_000;
    const geckoIds = Object.values(COINGECKO_MAP).join(',');
    const geckoMarketsPromise = shouldFetchGecko
      ? safeFetchJson<
          Array<{
            id: string;
            symbol: string;
            current_price?: number;
            high_24h?: number;
            low_24h?: number;
            total_volume?: number;
            price_change_percentage_24h?: number;
            image?: string;
          }>
        >(
          `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${geckoIds}&order=market_cap_desc&sparkline=false&price_change_percentage=24h`
        ).then((res) => {
          if (Array.isArray(res) && res.length > 0) lastGeckoFetchAt = Date.now();
          return res;
        })
      : Promise.resolve(null);

    // 1b. Live Coinbase + KuCoin L2 order book snapshot for catalog cryptos (real mid-price + real buyPressurePct)
    const cryptoSymbols = Object.keys(COINGECKO_MAP);
    const liveBookPromise = Promise.allSettled(
      cryptoSymbols.map((sym) => fetchLiveOrderBook(sym))
    ).then((results) => {
      const map = new Map<string, LiveOrderBook>();
      results.forEach((r, idx) => {
        if (r.status === 'fulfilled' && r.value) map.set(cryptoSymbols[idx], r.value);
      });
      return map;
    });

    // 2. Open ER-API for all 8 international FX pairs (throttled to max 1 call per 60s)
    const shouldFetchErApi = lastErApiFetchAt === 0 || now - lastErApiFetchAt >= 60_000;
    const erApiPromise = shouldFetchErApi
      ? safeFetchJson<{
          result?: string;
          rates?: Record<string, number>;
        }>('https://open.er-api.com/v6/latest/USD').then((res) => {
          if (res?.result === 'success') lastErApiFetchAt = Date.now();
          return res;
        })
      : Promise.resolve(null);

    // 3. Yahoo Finance snapshots in parallel (27 stocks, commodities, indices, ETFs)
    const yahooEntries = Object.entries(YAHOO_MAP);
    const yahooPromises = yahooEntries.map(async ([symbol, ySymbol]) => {
      const data = await fetchYahooChart(ySymbol, '5d', '1h');
      return { symbol, data };
    });

    // 3b. TradingView Scanner (45/45 real technical indicators + Wall St. analyst consensus & targets)
    const tvPromise = refreshTradingViewCache(force);

    // 3c. Crypto Fear & Greed Index (Alternative.me, cached 10m)
    const fngPromise = fetchFearGreedIndex();

    const [geckoMarkets, liveBooksMap, erApiData, yahooResults, , fearGreed] = await Promise.all([
      geckoMarketsPromise,
      liveBookPromise,
      erApiPromise,
      Promise.all(yahooPromises),
      tvPromise,
      fngPromise,
    ]);

    const geckoById = new Map<string, NonNullable<typeof geckoMarkets>[number]>();
    if (Array.isArray(geckoMarkets)) {
      for (const row of geckoMarkets) geckoById.set(row.id, row);
    }

  const yahooMap = new Map<string, (typeof yahooResults)[number]['data']>();
  for (const r of yahooResults) {
    if (r.data) yahooMap.set(r.symbol, r.data);
  }

  const nextAssets: MarketAsset[] = BASE_ASSETS_CATALOG.map((base) => {
    const prev = prevBySymbol.get(base.symbol);
    let asset: MarketAsset = prev ? { ...prev } : { ...base, updatedAt: updatedIso };

    // Crypto (CoinGecko batched + real Coinbase/KuCoin L2 order book mid-price & pressure)
    const gId = COINGECKO_MAP[base.symbol];
    const liveBook = liveBooksMap.get(base.symbol);
    if (gId && geckoById.has(gId)) {
      const row = geckoById.get(gId)!;
      const price = Number(row.current_price);
      if (Number.isFinite(price) && price > 0) {
        liveCount += 1;
        const change = Number(row.price_change_percentage_24h);
        const moveFactor = Number.isFinite(change) ? Math.max(0.008, Math.abs(change) / 100) : 0.02;
        const spark =
          asset.dataStatus === 'reference'
            ? [
                price * (1 - moveFactor * 0.9),
                price * (1 - moveFactor * 0.55),
                price * (1 - moveFactor * 0.7),
                price * (1 - moveFactor * 0.4),
                price * (1 - moveFactor * 0.25),
                price * (1 - moveFactor * 0.35),
                price * (1 - moveFactor * 0.1),
                price,
              ].map((v) => Number(v.toFixed(base.decimals)))
            : [...asset.sparkline.slice(-7), price];
        asset = {
          ...asset,
          price,
          change24hPct: Number.isFinite(change) ? Number(change.toFixed(2)) : asset.change24hPct,
          high24h:
            Number.isFinite(Number(row.high_24h)) && Number(row.high_24h) > 0
              ? Number(row.high_24h)
              : Number((price * (1 + moveFactor * 0.65)).toFixed(base.decimals)),
          low24h:
            Number.isFinite(Number(row.low_24h)) && Number(row.low_24h) > 0
              ? Number(row.low_24h)
              : Number((price * (1 - moveFactor * 0.65)).toFixed(base.decimals)),
          volume24hUsd: Number.isFinite(Number(row.total_volume)) ? Number(row.total_volume) : asset.volume24hUsd,
          logoUrl: row.image || asset.logoUrl,
          source: 'CoinGecko',
          dataStatus: 'live',
          updatedAt: updatedIso,
          sparkline: spark,
        };
      }
    } else if (gId && prev && prev.dataStatus === 'live') {
      // Between CoinGecko refreshes, preserve live status
      liveCount += 1;
    }

    if (gId && liveBook && liveBook.topBids[0] && liveBook.topAsks[0]) {
      const midPrice = Number(((liveBook.topBids[0].price + liveBook.topAsks[0].price) / 2).toFixed(base.decimals));
      const hadLive = asset.dataStatus === 'live' && geckoById.has(gId) === false;
      asset = {
        ...asset,
        price: Number.isFinite(midPrice) && midPrice > 0 ? midPrice : asset.price,
        buyPressurePct: liveBook.buyPressurePct,
        source: liveBook.exchanges.join(' + ') || asset.source,
        dataStatus: 'live',
        updatedAt: liveBook.updatedAt,
        sparkline:
          asset.sparkline.length > 0
            ? [...asset.sparkline.slice(-7), midPrice]
            : [midPrice],
      };
      if (!geckoById.has(gId) && !hadLive) {
        liveCount += 1;
      }
    }

    // FX (Open ER-API)
    if (FX_PAIRS.includes(base.symbol) && erApiData?.result === 'success' && erApiData.rates) {
      const fxPrice = calcFxRate(base.symbol, erApiData.rates);
      if (fxPrice && Number.isFinite(fxPrice) && fxPrice > 0) {
        liveCount += 1;
        const rounded = Number(fxPrice.toFixed(base.decimals));
        const spark =
          asset.dataStatus === 'reference'
            ? [
                rounded * 0.996,
                rounded * 0.997,
                rounded * 0.998,
                rounded * 0.9975,
                rounded * 0.999,
                rounded * 0.9985,
                rounded * 0.9995,
                rounded,
              ].map((v) => Number(v.toFixed(base.decimals)))
            : [...asset.sparkline.slice(-7), rounded];
        asset = {
          ...asset,
          price: rounded,
          high24h: Number((rounded * 1.004).toFixed(base.decimals)),
          low24h: Number((rounded * 0.996).toFixed(base.decimals)),
          source: 'ExchangeRate API',
          dataStatus: 'live',
          updatedAt: updatedIso,
          sparkline: spark,
        };
      }
    } else if (FX_PAIRS.includes(base.symbol) && prev && prev.dataStatus === 'live' && !shouldFetchErApi) {
      liveCount += 1;
    }

    // Equities, Commodities, Indices, ETFs (Yahoo Finance)
    if (YAHOO_MAP[base.symbol] && yahooMap.has(base.symbol)) {
      const yRes = yahooMap.get(base.symbol)?.chart?.result?.[0];
      const meta = yRes?.meta;
      const price = Number(meta?.regularMarketPrice);
      const prevClose = Number(meta?.chartPreviousClose ?? meta?.previousClose);
      if (Number.isFinite(price) && price > 0) {
        liveCount += 1;
        const closes = (yRes?.indicators?.quote?.[0]?.close || []).filter(
          (v): v is number => typeof v === 'number' && Number.isFinite(v)
        );
        const sampled =
          closes.length >= 8
            ? closes.slice(-24).filter((_, idx, arr) => idx % Math.max(1, Math.floor(arr.length / 8)) === 0).slice(-8)
            : [...asset.sparkline.slice(-7), price];
        const pct =
          Number.isFinite(prevClose) && prevClose > 0
            ? ((price - prevClose) / prevClose) * 100
            : asset.change24hPct;
        asset = {
          ...asset,
          price,
          change24hPct: Number(pct.toFixed(2)),
          high24h:
            typeof meta?.regularMarketDayHigh === 'number' && meta.regularMarketDayHigh > 0
              ? meta.regularMarketDayHigh
              : asset.high24h,
          low24h:
            typeof meta?.regularMarketDayLow === 'number' && meta.regularMarketDayLow > 0
              ? meta.regularMarketDayLow
              : asset.low24h,
          volume24hUsd:
            typeof meta?.regularMarketVolume === 'number' && meta.regularMarketVolume > 0
              ? meta.regularMarketVolume * price
              : asset.volume24hUsd,
          source: 'Yahoo Finance',
          dataStatus: 'live',
          updatedAt: updatedIso,
          sparkline: sampled.length > 1 ? sampled : asset.sparkline,
        };
      }
    }

    // Apply REAL TradingView 20-indicator technicals + REAL Wall Street analyst consensus & targets
    asset = applyRealIntelligence(asset, tvCache.get(base.symbol));

    // For non-crypto assets, derive truthful intraday flow pressure from real day high/low range
    if (!gId && asset.high24h > asset.low24h) {
      const rangePos = Math.round(((asset.price - asset.low24h) / (asset.high24h - asset.low24h)) * 100);
      asset.buyPressurePct = Math.min(92, Math.max(8, rangePos));
    }

    // Truthful cache indicator if feed missed on refresh
    if (
      (gId && shouldFetchGecko && !geckoById.has(gId) && !liveBook && asset.dataStatus === 'live') ||
      (FX_PAIRS.includes(base.symbol) && shouldFetchErApi && !erApiData?.rates && asset.dataStatus === 'live') ||
      (YAHOO_MAP[base.symbol] && !yahooMap.has(base.symbol) && asset.dataStatus === 'live')
    ) {
      asset.dataStatus = 'cached';
    }

    return asset;
  });

  quotesCache = {
    assets: nextAssets,
    fetchedAt: now,
    liveCount,
  };

  // Anchor untouched initial desk signals to REAL live quotes, REAL consensus & REAL analyst/technical targets
  if (!signalsSyncedToLive && liveCount > 0 && tvCache.size > 0) {
    const bySymbol = new Map(nextAssets.map((a) => [a.symbol, a]));
    let changed = false;
    store.signals = store.signals.map((sig) => {
      if (sig.origin !== 'MESA' || !sig.id.endsWith('-01')) return sig;
      const liveAsset = bySymbol.get(sig.symbol);
      if (!liveAsset || liveAsset.dataStatus !== 'live') return sig;
      changed = true;
      const p = liveAsset.price;
      const dec = liveAsset.decimals;
      const realBias = liveAsset.consensusBias;
      const dir: SignalDirection = realBias === 'NEUTRO' ? sig.direction : realBias;
      const isBuy = dir !== 'VENDA';
      const entry = Number(p.toFixed(dec));
      const stop = Number((isBuy ? p * 0.968 : p * 1.032).toFixed(dec));
      const analystTarget = liveAsset.technicals?.targetMeanPrice;
      const hasValidTarget =
        typeof analystTarget === 'number' &&
        ((isBuy && analystTarget > p * 1.02) || (!isBuy && analystTarget < p * 0.98));
      const tp1 = Number((isBuy ? p * 1.035 : p * 0.965).toFixed(dec));
      const tp2 = hasValidTarget
        ? Number(analystTarget!.toFixed(dec))
        : Number((isBuy ? p * 1.07 : p * 0.93).toFixed(dec));
      const risk = Math.abs(entry - stop);
      const reward = Math.abs(tp2 - entry);
      const rr = risk > 0 ? Number((reward / risk).toFixed(2)) : sig.riskReward;
      const totalKindLabel =
        liveAsset.technicals?.consensusKind === 'analistas'
          ? `${liveAsset.technicals.analystTotal} analistas Wall St.`
          : `${liveAsset.sourcesAgreeing + liveAsset.sourcesNeutral + liveAsset.sourcesDiverging} indicadores técnicos`;
      const rsiTxt = liveAsset.technicals?.rsi != null ? `RSI ${liveAsset.technicals.rsi}` : '';
      const adxTxt = liveAsset.technicals?.adx != null ? `ADX ${liveAsset.technicals.adx}` : '';
      const liveThesis = `Leitura em tempo real (${totalKindLabel}): ${liveAsset.consensusScore}% alinhamento ${dir.toLowerCase()}${rsiTxt ? ` · ${rsiTxt}` : ''}${adxTxt ? ` · ${adxTxt}` : ''}${hasValidTarget ? ` · Alvo médio analistas ${tp2}` : ''}.`;
      return {
        ...sig,
        direction: dir,
        entryPrice: entry,
        stopLoss: stop,
        tp1,
        tp2,
        riskReward: rr,
        consensusPct: liveAsset.consensusScore,
        sourcesBuy: dir === 'VENDA' ? liveAsset.sourcesDiverging : liveAsset.sourcesAgreeing,
        sourcesNeutral: liveAsset.sourcesNeutral,
        sourcesSell: dir === 'VENDA' ? liveAsset.sourcesAgreeing : liveAsset.sourcesDiverging,
        thesis: liveThesis,
        createdAt: updatedIso,
      };
    });
    if (changed) {
      signalsSyncedToLive = true;
      saveStore();
    }
  }

  return {
    assets: nextAssets,
    liveCount,
    fetchedAt: updatedIso,
    fearGreed,
  };
  })();

  try {
    return await quotesInFlight;
  } finally {
    quotesInFlight = null;
  }
}

function safeParseJsonBlock<T>(rawText: string | undefined): T | null {
  if (!rawText) return null;
  const trimmed = rawText.trim();
  const tryParse = (s: string) => {
    try {
      return JSON.parse(s) as T;
    } catch {
      return null;
    }
  };
  const direct = tryParse(trimmed);
  if (direct) return direct;
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) {
    const fenced = tryParse(fence[1].trim());
    if (fenced) return fenced;
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return tryParse(trimmed.slice(firstBrace, lastBrace + 1));
  }
  return null;
}

function sanitizeDirection(val: unknown): SignalDirection {
  const s = String(val ?? '').toUpperCase();
  if (s.includes('COMPRA') || s.includes('BUY') || s.includes('BULL')) return 'COMPRA';
  if (s.includes('VENDA') || s.includes('SELL') || s.includes('BEAR')) return 'VENDA';
  return 'NEUTRO';
}

function formatHistoryLabel(tsMs: number, range: '1D' | '7D' | '30D' | '90D'): string {
  const d = new Date(tsMs);
  if (range === '1D') {
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function buildReferenceHistory(
  asset: MarketAsset,
  range: '1D' | '7D' | '30D' | '90D'
): AssetHistoryPoint[] {
  const base = asset.sparkline.length > 0 ? asset.sparkline : [asset.price * 0.99, asset.price];
  const points: AssetHistoryPoint[] = [];
  const total = 16;
  const spanMs =
    range === '1D'
      ? 24 * 3600_000
      : range === '7D'
      ? 7 * 24 * 3600_000
      : range === '30D'
      ? 30 * 24 * 3600_000
      : 90 * 24 * 3600_000;
  const now = Date.now();
  for (let i = 0; i < total; i++) {
    const t = i / (total - 1);
    const idx = Math.min(base.length - 1, Math.floor(t * (base.length - 1)));
    const nextIdx = Math.min(base.length - 1, idx + 1);
    const frac = t * (base.length - 1) - idx;
    const interpolated = base[idx] + (base[nextIdx] - base[idx]) * frac;
    const ts = now - (1 - t) * spanMs;
    points.push({
      label: formatHistoryLabel(ts, range),
      price: Number(interpolated.toFixed(asset.decimals)),
    });
  }
  return points;
}

// --- Express App ---
const app = express();
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(ai),
    liveQuotesCount: quotesCache.liveCount,
    sseClients: quoteStreamClients.size,
  });
});

// Market Quotes (JSON endpoint)
app.get('/api/market/quotes', async (req, res) => {
  try {
    const force = req.query.force === '1';
    const result = await refreshMarketQuotes(force);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Falha ao consultar cotações de mercado.', details: String(err) });
  }
});

// Real-Time Server-Sent Events (SSE) stream for all quotes + auto daily reports
app.get('/api/stream/quotes', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  quoteStreamClients.add(res);

  // Immediately push current snapshot
  const initialPayload = {
    assets: quotesCache.assets,
    liveCount: quotesCache.liveCount,
    fetchedAt: quotesCache.fetchedAt > 0 ? new Date(quotesCache.fetchedAt).toISOString() : new Date().toISOString(),
    fearGreed: fearGreedCache,
  };
  res.write(`event: quotes\ndata: ${JSON.stringify(initialPayload)}\n\n`);

  const keepAlive = setInterval(() => {
    if (!res.writableEnded) {
      res.write(': keepalive\n\n');
    }
  }, 25_000);

  req.on('close', () => {
    clearInterval(keepAlive);
    quoteStreamClients.delete(res);
  });
});

// Real-Time SSE stream for L2 Order Book (Coinbase + KuCoin live aggregation for crypto; truthful live price tick for others)
app.get('/api/stream/orderbook/:symbol', (req, res) => {
  const symbol = decodeURIComponent(req.params.symbol).toUpperCase();
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  let pushing = false;

  const pushUpdate = async () => {
    if (closed || pushing || res.writableEnded) return;
    pushing = true;
    try {
      const orderBook = await fetchLiveOrderBook(symbol);
      const asset = findAnyAsset(symbol);
      if (!closed && !res.writableEnded) {
        const payload = {
          symbol,
          orderBook,
          price:
            orderBook && orderBook.topBids[0] && orderBook.topAsks[0]
              ? Number(((orderBook.topBids[0].price + orderBook.topAsks[0].price) / 2).toFixed(asset?.decimals ?? 2))
              : asset?.price,
          buyPressurePct: orderBook?.buyPressurePct ?? asset?.buyPressurePct ?? 50,
          updatedAt: new Date().toISOString(),
        };
        res.write(`event: orderbook\ndata: ${JSON.stringify(payload)}\n\n`);
      }
    } catch {
      // Ignore transient upstream glitches; next tick retries cleanly
    } finally {
      pushing = false;
    }
  };

  pushUpdate();
  const interval = setInterval(pushUpdate, 2500);
  const keepAlive = setInterval(() => {
    if (!closed && !res.writableEnded) res.write(': keepalive\n\n');
  }, 25_000);

  req.on('close', () => {
    closed = true;
    clearInterval(interval);
    clearInterval(keepAlive);
  });
});

// On-demand international asset lookup (Stocks, ETFs, Crypto, FX, Commodities — NO Brazilian .SA assets)
app.post('/api/market/lookup', async (req, res) => {
  const rawQuery = String(req.body?.query || '').trim();
  if (!rawQuery || rawQuery.length < 1 || rawQuery.length > 32) {
    res.status(400).json({ error: 'Digite um ticker internacional válido (ex.: TSM, PLTR, ASML, PEPE, EUR/JPY).' });
    return;
  }

  await refreshMarketQuotes(false);
  const upper = rawQuery.toUpperCase().replace(/\s+/g, '');

  // Check existing catalog / custom cache first
  const existing =
    quotesCache.assets.find(
      (a) =>
        a.symbol.toUpperCase() === upper ||
        a.symbol.replace('/USD', '').toUpperCase() === upper ||
        a.displayName.toUpperCase().includes(rawQuery.toUpperCase())
    ) || customAssets.get(upper);
  if (existing) {
    res.json({ asset: existing, alreadyInCatalog: !existing.isCustomLookup });
    return;
  }

  // Block explicit Brazilian tickers
  if (upper.endsWith('.SA') || upper.includes('BRL')) {
    res.status(400).json({
      error: 'A plataforma Atlas Club Intelligence é focada exclusivamente no mercado internacional. Busque ativos globais (ex.: TSM, COIN, PLTR, EUR/JPY, XPT/USD).',
    });
    return;
  }

  try {
    const cleanCryptoQuery = upper.replace(/\/USD$|USDT$/i, '');
    const fxMatch = upper.match(/^([A-Z]{3})\/?([A-Z]{3})$/);

    const [ySearch, cgSearch, fxRates] = await Promise.all([
      safeFetchJson<{
        quotes?: Array<{
          symbol: string;
          shortname?: string;
          longname?: string;
          quoteType?: string;
          sector?: string;
          exchange?: string;
        }>;
      }>(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(rawQuery)}&quotesCount=8&newsCount=0`),
      safeFetchJson<{
        coins?: Array<{ id: string; symbol: string; name: string; large?: string; thumb?: string }>;
      }>(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(cleanCryptoQuery)}`),
      fxMatch
        ? safeFetchJson<{ result?: string; rates?: Record<string, number> }>('https://open.er-api.com/v6/latest/USD')
        : Promise.resolve(null),
    ]);

    // 1. Try Forex pair if query looks like XXX/YYY or XXXYYY
    if (fxMatch && fxRates?.result === 'success' && fxRates.rates) {
      const [, baseCur, quoteCur] = fxMatch;
      const rBase = baseCur === 'USD' ? 1 : fxRates.rates[baseCur];
      const rQuote = quoteCur === 'USD' ? 1 : fxRates.rates[quoteCur];
      if (rBase && rQuote && baseCur !== 'BRL' && quoteCur !== 'BRL') {
        const pairSymbol = `${baseCur}/${quoteCur}`;
        const priceVal = rQuote / rBase;
        const decimals = quoteCur === 'JPY' ? 2 : 4;
        const rounded = Number(priceVal.toFixed(decimals));
        const flagCode = (c: string) => c.slice(0, 2).toLowerCase();
        let fxAsset: MarketAsset = {
          symbol: pairSymbol,
          displayName: `${baseCur} / ${quoteCur}`,
          assetClass: 'Forex & Moedas',
          price: rounded,
          change24hPct: 0,
          high24h: Number((rounded * 1.004).toFixed(decimals)),
          low24h: Number((rounded * 0.996).toFixed(decimals)),
          volume24hUsd: null,
          currency: 'USD',
          decimals,
          source: 'ExchangeRate API',
          dataStatus: 'live',
          updatedAt: new Date().toISOString(),
          consensusScore: 50,
          consensusBias: 'NEUTRO',
          sourcesAgreeing: 0,
          sourcesNeutral: 0,
          sourcesDiverging: 0,
          buyPressurePct: 50,
          volatility: 'Moderada',
          sessionHint: 'Mercado Forex Global 24/5',
          sectorLabel: 'Forex Internacional · Sob demanda',
          fxFlags: [flagCode(baseCur), flagCode(quoteCur)],
          brandColor: '#1E3A8A',
          brandMark: baseCur,
          isCustomLookup: true,
          sparkline: [rounded * 0.997, rounded * 0.998, rounded * 0.999, rounded * 0.9985, rounded],
        };
        const tvFx = await fetchTradingViewSingle(pairSymbol, 'Forex & Moedas');
        fxAsset = applyRealIntelligence(fxAsset, tvFx ?? undefined);
        customAssets.set(fxAsset.symbol.toUpperCase(), fxAsset);
        res.json({ asset: fxAsset, alreadyInCatalog: false });
        return;
      }
    }

    // 2. Try exact international Yahoo Equity/ETF/Index match first (skipping .SA Brazilian assets and obscure suffixes)
    const validYahooQuotes = (ySearch?.quotes || []).filter(
      (q) =>
        q.symbol &&
        !q.symbol.endsWith('.SA') &&
        !q.symbol.includes('BRL') &&
        ['EQUITY', 'ETF', 'INDEX', 'FUTURE', 'COMMODITY', 'CURRENCY'].includes(
          String(q.quoteType || '').toUpperCase()
        ) &&
        (q.symbol.toUpperCase() === upper || !q.symbol.includes('.') || q.symbol.endsWith('.L') || q.symbol.endsWith('.AS') || q.symbol.endsWith('.DE'))
    );
    const exactYahoo =
      validYahooQuotes.find((q) => q.symbol.toUpperCase() === upper) ||
      (!upper.includes('/USD') ? validYahooQuotes[0] : undefined);

    const exactCrypto = (cgSearch?.coins || []).find(
      (c) => c.symbol.toUpperCase() === cleanCryptoQuery || c.id.toUpperCase() === cleanCryptoQuery
    );

    // Prefer exact crypto when user typed BTC-like slash pair or exact crypto symbol without an exact Yahoo ticker match
    if (exactCrypto && (upper.includes('/USD') || !exactYahoo || exactYahoo.symbol.toUpperCase() !== upper)) {
      const simpleCg = await safeFetchJson<
        Record<string, { usd?: number; usd_24h_vol?: number; usd_24h_change?: number }>
      >(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(
          exactCrypto.id
        )}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true`
      );
      const sRow = simpleCg?.[exactCrypto.id];
      const fallbackMarkets = !sRow?.usd
        ? await safeFetchJson<
            Array<{
              id: string;
              symbol: string;
              name: string;
              image?: string;
              current_price?: number;
              high_24h?: number;
              low_24h?: number;
              total_volume?: number;
              price_change_percentage_24h?: number;
            }>
          >(
            `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(
              exactCrypto.id
            )}&sparkline=false&price_change_percentage=24h`
          )
        : null;
      const mRow = fallbackMarkets?.[0];
      const price = Number(sRow?.usd ?? mRow?.current_price ?? 0);
      if (Number.isFinite(price) && price > 0) {
        const decimals = price < 0.0001 ? 8 : price < 0.01 ? 6 : price < 2 ? 4 : 2;
        const chg = Number(sRow?.usd_24h_change ?? mRow?.price_change_percentage_24h ?? 0);
        const vol = Number(sRow?.usd_24h_vol ?? mRow?.total_volume ?? 0);
        const move = Math.max(0.01, Math.abs(chg) / 100);
        const sym = `${exactCrypto.symbol.toUpperCase()}/USD`;
        let cryptoAsset: MarketAsset = {
          symbol: sym,
          displayName: exactCrypto.name,
          assetClass: 'Criptomoedas',
          price: Number(price.toFixed(decimals)),
          change24hPct: Number(chg.toFixed(2)),
          high24h: Number((mRow?.high_24h || price * (1 + move * 0.7)).toFixed(decimals)),
          low24h: Number((mRow?.low_24h || price * (1 - move * 0.7)).toFixed(decimals)),
          volume24hUsd: vol > 0 ? vol : null,
          currency: 'USD',
          decimals,
          source: 'CoinGecko',
          dataStatus: 'live',
          updatedAt: new Date().toISOString(),
          consensusScore: 50,
          consensusBias: 'NEUTRO',
          sourcesAgreeing: 0,
          sourcesNeutral: 0,
          sourcesDiverging: 0,
          buyPressurePct: 50,
          volatility: 'Alta',
          sessionHint: '24/7 · Consulta sob demanda',
          sectorLabel: 'Criptoativo Internacional · Sob demanda',
          coinGeckoId: exactCrypto.id,
          logoUrl: mRow?.image || exactCrypto.large || exactCrypto.thumb,
          brandColor: '#F59E0B',
          brandMark: exactCrypto.symbol.toUpperCase().slice(0, 4),
          isCustomLookup: true,
          sparkline: [
            price * (1 - move * 0.8),
            price * (1 - move * 0.45),
            price * (1 - move * 0.6),
            price * (1 - move * 0.25),
            price,
          ].map((v) => Number(v.toFixed(decimals))),
        };
        const [tvCrypto, realBook] = await Promise.all([
          fetchTradingViewSingle(sym, 'Criptomoedas'),
          fetchLiveOrderBook(sym),
        ]);
        cryptoAsset = applyRealIntelligence(cryptoAsset, tvCrypto ?? undefined);
        if (realBook) {
          cryptoAsset.buyPressurePct = realBook.buyPressurePct;
          cryptoAsset.source = realBook.exchanges.join(' + ');
        }
        customAssets.set(sym, cryptoAsset);
        res.json({ asset: cryptoAsset, alreadyInCatalog: false });
        return;
      }
    }

    // 3. Yahoo Finance live lookup for international stocks, ETFs, indices, futures
    if (exactYahoo) {
      const yChart = await fetchYahooChart(exactYahoo.symbol, '5d', '1h');
      const yRes = yChart?.chart?.result?.[0];
      const meta = yRes?.meta;
      const price = Number(meta?.regularMarketPrice);
      if (Number.isFinite(price) && price > 0) {
        const prevClose = Number(meta?.chartPreviousClose ?? meta?.previousClose);
        const pct = Number.isFinite(prevClose) && prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : 0;
        const closes = (yRes?.indicators?.quote?.[0]?.close || []).filter(
          (v): v is number => typeof v === 'number' && Number.isFinite(v)
        );
        const qType = String(exactYahoo.quoteType || '').toUpperCase();
        const assetClass: MarketAsset['assetClass'] =
          qType === 'ETF'
            ? 'ETFs'
            : qType === 'INDEX'
            ? 'Índices Globais'
            : qType === 'FUTURE' || qType === 'COMMODITY'
            ? 'Ouro & Commodities'
            : 'Ações EUA';
        const decimals = price < 2 ? 4 : 2;
        const sym = exactYahoo.symbol.toUpperCase();
        let lookedUp: MarketAsset = {
          symbol: sym,
          displayName: exactYahoo.shortname || exactYahoo.longname || meta?.shortName || sym,
          assetClass,
          price: Number(price.toFixed(decimals)),
          change24hPct: Number(pct.toFixed(2)),
          high24h: Number((meta?.regularMarketDayHigh || price * 1.015).toFixed(decimals)),
          low24h: Number((meta?.regularMarketDayLow || price * 0.985).toFixed(decimals)),
          volume24hUsd:
            typeof meta?.regularMarketVolume === 'number' && meta.regularMarketVolume > 0
              ? meta.regularMarketVolume * price
              : null,
          currency: qType === 'INDEX' ? 'PTS' : 'USD',
          decimals,
          source: 'Yahoo Finance',
          dataStatus: 'live',
          updatedAt: new Date().toISOString(),
          consensusScore: 50,
          consensusBias: 'NEUTRO',
          sourcesAgreeing: 0,
          sourcesNeutral: 0,
          sourcesDiverging: 0,
          buyPressurePct:
            (meta?.regularMarketDayHigh || 0) > (meta?.regularMarketDayLow || 0)
              ? Math.min(92, Math.max(8, Math.round(((price - meta!.regularMarketDayLow!) / (meta!.regularMarketDayHigh! - meta!.regularMarketDayLow!)) * 100)))
              : 50,
          volatility: Math.abs(pct) > 2.5 ? 'Alta' : Math.abs(pct) > 1 ? 'Moderada' : 'Baixa',
          sessionHint: 'Mercado Internacional · Sob demanda',
          sectorLabel: exactYahoo.sector ? `${exactYahoo.sector} · Sob demanda` : `${assetClass} · ${exactYahoo.exchange || 'Global'}`,
          yahooSymbol: sym,
          logoUrl:
            qType === 'EQUITY' || qType === 'ETF'
              ? `https://financialmodelingprep.com/image-stock/${sym}.png`
              : undefined,
          logoFallbackUrl:
            qType === 'EQUITY' || qType === 'ETF'
              ? `https://assets.parqet.com/logos/symbol/${sym}?format=png`
              : undefined,
          brandColor: '#FACC15',
          brandMark: sym.replace(/[^A-Z0-9]/g, '').slice(0, 3),
          isCustomLookup: true,
          sparkline:
            closes.length >= 6
              ? closes.slice(-8).map((v) => Number(v.toFixed(decimals)))
              : [price * 0.99, price * 0.995, price],
        };
        const tvMatch = await fetchTradingViewSingle(sym, assetClass);
        lookedUp = applyRealIntelligence(lookedUp, tvMatch ?? undefined);
        customAssets.set(sym, lookedUp);
        res.json({ asset: lookedUp, alreadyInCatalog: false });
        return;
      }
    }

    res.status(404).json({
      error: `Ativo internacional "${rawQuery}" não encontrado. Tente o ticker oficial (ex.: TSM, PLTR, ASML, COIN, PEPE, EUR/JPY).`,
    });
  } catch {
    res.status(502).json({ error: 'Não foi possível consultar o ativo no momento. Tente novamente.' });
  }
});

// Asset Detail (history + real crypto order book)
app.get('/api/market/asset/:symbol', async (req, res) => {
  const symbol = decodeURIComponent(req.params.symbol);
  const rangeParam = String(req.query.range || '7D').toUpperCase();
  const range: '1D' | '7D' | '30D' | '90D' =
    rangeParam === '1D' || rangeParam === '30D' || rangeParam === '90D' ? rangeParam : '7D';

  await refreshMarketQuotes(false);
  const asset = findAnyAsset(symbol);
  if (!asset) {
    res.status(404).json({ error: 'Ativo não encontrado.' });
    return;
  }

  let points: AssetHistoryPoint[] = [];
  let source = asset.source;
  let orderBook: AssetDetailResponse['orderBook'] = undefined;

  const cgId = asset.coinGeckoId || COINGECKO_MAP[symbol];
  if (cgId) {
    const daysMap = { '1D': 1, '7D': 7, '30D': 30, '90D': 90 };
    const [cgChart, realBook] = await Promise.all([
      safeFetchJson<{ prices?: Array<[number, number]> }>(
        `https://api.coingecko.com/api/v3/coins/${cgId}/market_chart?vs_currency=usd&days=${daysMap[range]}`
      ),
      fetchLiveOrderBook(symbol),
    ]);
    orderBook = realBook ?? undefined;
    if (Array.isArray(cgChart?.prices) && cgChart.prices.length > 2) {
      const step = Math.max(1, Math.floor(cgChart.prices.length / 36));
      points = cgChart.prices
        .filter((_, idx) => idx % step === 0 || idx === cgChart.prices!.length - 1)
        .map(([ts, p]) => ({
          label: formatHistoryLabel(ts, range),
          price: Number(Number(p).toFixed(asset.decimals)),
        }));
      source = 'CoinGecko';
    }
  } else {
    const ySym =
      asset.yahooSymbol ||
      YAHOO_MAP[symbol] ||
      (asset.fxFlags ? `${symbol.replace('/', '')}=X` : null);
    if (ySym) {
      const yRangeMap = { '1D': '1d', '7D': '5d', '30D': '1mo', '90D': '3mo' };
      const yIntMap = { '1D': '30m', '7D': '1h', '30D': '1d', '90D': '1d' };
      const yData = await fetchYahooChart(ySym, yRangeMap[range], yIntMap[range]);
      const result = yData?.chart?.result?.[0];
      const ts = result?.timestamp || [];
      const closes = result?.indicators?.quote?.[0]?.close || [];
      const vols = result?.indicators?.quote?.[0]?.volume || [];
      const parsed: AssetHistoryPoint[] = [];
      for (let i = 0; i < ts.length; i++) {
        const c = closes[i];
        if (typeof c === 'number' && Number.isFinite(c)) {
          parsed.push({
            label: formatHistoryLabel(ts[i] * 1000, range),
            price: Number(c.toFixed(asset.decimals)),
            volume: typeof vols[i] === 'number' ? vols[i]! : undefined,
          });
        }
      }
      if (parsed.length >= 2) {
        points = parsed;
        source = 'Yahoo Finance';
      }
    }
  }

  if (points.length < 2) {
    points = buildReferenceHistory(asset, range);
    source = 'Referência de Painel';
  }

  const payload: AssetDetailResponse = {
    symbol,
    range,
    points,
    orderBook,
    source,
    updatedAt: new Date().toISOString(),
  };
  res.json(payload);
});

// --- Store Endpoints ---
app.get('/api/bootstrap', async (_req, res) => {
  const quotes = await refreshMarketQuotes(false);
  res.json({
    assets: quotes.assets,
    liveCount: quotes.liveCount,
    quotesFetchedAt: quotes.fetchedAt,
    fearGreed: quotes.fearGreed ?? fearGreedCache,
    signals: store.signals,
    reports: store.reports,
    tickets: store.tickets,
    settings: store.settings,
    aiConfigured: Boolean(ai),
  });
});

app.get('/api/signals', (_req, res) => {
  res.json(store.signals);
});

app.post('/api/signals', (req, res) => {
  const body = req.body as Partial<TradeSignal>;
  const symbol = String(body.symbol || '').trim().toUpperCase();
  const entryPrice = Number(body.entryPrice);
  const stopLoss = Number(body.stopLoss);
  const tp1 = Number(body.tp1);
  const tp2 = Number(body.tp2 || tp1);
  if (!symbol || !Number.isFinite(entryPrice) || !Number.isFinite(stopLoss) || !Number.isFinite(tp1)) {
    res.status(400).json({ error: 'Preencha ativo, entrada, stop loss e alvo TP1 corretamente.' });
    return;
  }
  const risk = Math.abs(entryPrice - stopLoss);
  const reward = Math.abs(tp2 - entryPrice);
  const rr = risk > 0 ? Number((reward / risk).toFixed(2)) : 0;
  const linkedAsset = findAnyAsset(symbol);
  const consensusPct = Math.min(99, Math.max(10, Math.round(Number(body.consensusPct ?? linkedAsset?.consensusScore ?? 65))));
  const totalSources = linkedAsset
    ? Math.max(1, linkedAsset.sourcesAgreeing + linkedAsset.sourcesNeutral + linkedAsset.sourcesDiverging)
    : 20;
  const agreeing = Math.round((consensusPct / 100) * totalSources);
  const neutral = Math.round((totalSources - agreeing) * 0.5);
  const opposing = Math.max(0, totalSources - agreeing - neutral);
  const dir = sanitizeDirection(body.direction);

  const signal: TradeSignal = {
    id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    symbol,
    displayName: String(body.displayName || symbol).slice(0, 60),
    assetClass: body.assetClass || 'Forex & Moedas',
    direction: dir,
    status: body.status || 'ATIVO',
    timeframe: String(body.timeframe || 'H4 / Swing').slice(0, 40),
    entryPrice,
    stopLoss,
    tp1,
    tp2,
    riskReward: rr,
    consensusPct,
    sourcesBuy: dir === 'VENDA' ? opposing : agreeing,
    sourcesNeutral: neutral,
    sourcesSell: dir === 'VENDA' ? agreeing : opposing,
    thesis: String(body.thesis || 'Sinal publicado pela mesa institucional com convergência de dados e fluxo.').slice(0, 800),
    catalysts: Array.isArray(body.catalysts)
      ? body.catalysts.map((c) => String(c).slice(0, 160)).slice(0, 5)
      : ['Convergência de fluxo institucional', 'Assimetria técnica favorável'],
    createdAt: new Date().toISOString(),
    author: String(body.author || 'Mesa Atlas Club').slice(0, 60),
    origin: body.origin === 'IA' ? 'IA' : 'MESA',
    sources: Array.isArray(body.sources) ? body.sources.slice(0, 8) : undefined,
  };
  store.signals = [signal, ...store.signals].slice(0, 60);
  saveStore();
  res.status(201).json(signal);
});

app.patch('/api/signals/:id', (req, res) => {
  const { id } = req.params;
  const idx = store.signals.findIndex((s) => s.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Sinal não encontrado.' });
    return;
  }
  const allowedStatus = new Set(['ATIVO', 'ALVO_ATINGIDO', 'STOP_ACIONADO', 'AGUARDANDO']);
  const nextStatus = req.body?.status;
  if (nextStatus && allowedStatus.has(nextStatus)) {
    store.signals[idx] = { ...store.signals[idx], status: nextStatus };
    saveStore();
  }
  res.json(store.signals[idx]);
});

app.delete('/api/signals/:id', (req, res) => {
  const { id } = req.params;
  store.signals = store.signals.filter((s) => s.id !== id);
  saveStore();
  res.json({ ok: true });
});

// Tickets CRUD
app.get('/api/tickets', (_req, res) => {
  res.json(store.tickets);
});

app.post('/api/tickets', (req, res) => {
  const {
    clientId,
    clientName,
    clientEmail,
    category,
    subject,
    message,
    relatedSymbol,
    priority,
  } = req.body || {};
  if (!subject || !message || !String(subject).trim() || !String(message).trim()) {
    res.status(400).json({ error: 'Assunto e mensagem são obrigatórios.' });
    return;
  }
  const now = new Date().toISOString();
  const ticket: SupportTicket = {
    id: `tkt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    clientId: String(clientId || 'atlas-member').slice(0, 80),
    clientName: String(clientName || 'Membro Atlas Club').slice(0, 80),
    clientEmail: String(clientEmail || '').slice(0, 120),
    category: (category as TicketCategory) || 'Dúvida Técnica',
    subject: String(subject).trim().slice(0, 120),
    status: 'ABERTO',
    priority:
      priority === 'Alta' || category === 'Validação de Ordem' || category === 'Cancelamento / Garantia'
        ? 'Alta'
        : 'Normal',
    relatedSymbol: relatedSymbol ? String(relatedSymbol).slice(0, 20) : undefined,
    createdAt: now,
    updatedAt: now,
    messages: [
      {
        id: `msg-${Date.now()}`,
        sender: 'CLIENTE',
        senderName: String(clientName || 'Membro Atlas Club').slice(0, 80),
        content: String(message).trim().slice(0, 2000),
        createdAt: now,
      },
    ],
  };
  store.tickets = [ticket, ...store.tickets].slice(0, 200);
  saveStore();
  res.status(201).json(ticket);
});

app.post('/api/tickets/:id/messages', (req, res) => {
  const idx = store.tickets.findIndex((t) => t.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Chamado não encontrado.' });
    return;
  }
  const content = String(req.body?.content || '').trim();
  if (!content) {
    res.status(400).json({ error: 'Digite uma mensagem.' });
    return;
  }
  const sender = req.body?.sender === 'CONCIERGE' ? 'CONCIERGE' : 'CLIENTE';
  const msg: TicketMessage = {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    sender,
    senderName: String(
      req.body?.senderName || (sender === 'CONCIERGE' ? 'João Diretor · Concierge' : store.tickets[idx].clientName)
    ).slice(0, 80),
    content: content.slice(0, 2000),
    createdAt: new Date().toISOString(),
  };
  const nextStatus: TicketStatus = sender === 'CONCIERGE' ? 'RESPONDIDO' : 'ABERTO';
  store.tickets[idx] = {
    ...store.tickets[idx],
    status: req.body?.nextStatus || nextStatus,
    updatedAt: msg.createdAt,
    messages: [...store.tickets[idx].messages, msg],
  };
  saveStore();
  res.json(store.tickets[idx]);
});

app.patch('/api/tickets/:id', (req, res) => {
  const idx = store.tickets.findIndex((t) => t.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Chamado não encontrado.' });
    return;
  }
  const valid = new Set(['ABERTO', 'EM_ANALISE', 'RESPONDIDO', 'RESOLVIDO']);
  if (req.body?.status && valid.has(req.body.status)) {
    store.tickets[idx] = {
      ...store.tickets[idx],
      status: req.body.status,
      updatedAt: new Date().toISOString(),
    };
    saveStore();
  }
  res.json(store.tickets[idx]);
});

// Workspace settings
app.get('/api/settings', (_req, res) => {
  res.json(store.settings);
});

app.put('/api/settings', (req, res) => {
  const incoming = req.body as Partial<WorkspaceSettings>;
  store.settings = {
    ...store.settings,
    whatsappCommunityUrl:
      typeof incoming.whatsappCommunityUrl === 'string'
        ? incoming.whatsappCommunityUrl.trim().slice(0, 300)
        : store.settings.whatsappCommunityUrl,
    conciergeWhatsappUrl:
      typeof incoming.conciergeWhatsappUrl === 'string'
        ? incoming.conciergeWhatsappUrl.trim().slice(0, 300)
        : store.settings.conciergeWhatsappUrl,
    supportEmail:
      typeof incoming.supportEmail === 'string'
        ? incoming.supportEmail.trim().slice(0, 120)
        : store.settings.supportEmail,
    hotmartManageUrl:
      typeof incoming.hotmartManageUrl === 'string'
        ? incoming.hotmartManageUrl.trim().slice(0, 300)
        : store.settings.hotmartManageUrl,
    announcementText:
      typeof incoming.announcementText === 'string'
        ? incoming.announcementText.trim().slice(0, 260)
        : store.settings.announcementText,
    announcementActive:
      typeof incoming.announcementActive === 'boolean'
        ? incoming.announcementActive
        : store.settings.announcementActive,
  };
  saveStore();
  res.json(store.settings);
});

// --- Live Financial News Fetcher (Google Notícias RSS — Strictly Recent & International) ---
const newsCache = new Map<string, { items: MarketNewsItem[]; fetchedAt: number }>();

const BR_DOMESTIC_NOISE_RE =
  /\b(ibovespa|ibov|b3|selic|copom|boletim focus|focus de 202|petrobras|bradesco|ita[uú]|ambev|magalu|lula|bolsonaro|haddad|governo federal|stf|congresso nacional|pix|tesouro direto|cdi|ipca-15|reais|d[oó]lar (fecha|sobe|cai|recua|avanca|avan[cç]a) a r\$|r\$\s*\d)\b/i;

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .trim();
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 48);
}

function parseRssItems(xml: string, limit = 6, maxAgeHours = 72): MarketNewsItem[] {
  const now = Date.now();
  const maxFutureMs = 15 * 60_000;
  const cutoffMs = now - maxAgeHours * 3600_000;
  const parsed: Array<MarketNewsItem & { ts: number }> = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  // Parse ALL items first before sorting by recency descending
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const pubDateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
    const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);

    const rawTitle = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
    const url = linkMatch ? decodeXmlEntities(linkMatch[1]) : '';
    const source = sourceMatch ? decodeXmlEntities(sourceMatch[1]) : 'Google Notícias';
    const cleanTitle =
      source && rawTitle.endsWith(` - ${source}`)
        ? rawTitle.slice(0, -` - ${source}`.length).trim()
        : rawTitle;

    if (!cleanTitle || !url || !/^https?:\/\//i.test(url)) continue;
    if (BR_DOMESTIC_NOISE_RE.test(cleanTitle)) continue;
    if (!pubDateMatch) continue;

    const ts = Date.parse(pubDateMatch[1].trim());
    if (Number.isNaN(ts) || ts < cutoffMs || ts > now + maxFutureMs) continue;

    parsed.push({
      title: cleanTitle.slice(0, 180),
      url,
      source: source.slice(0, 60),
      publishedAt: new Date(ts).toISOString(),
      ts,
    });
  }

  // Strictly newest first + deduplicate near-identical headlines
  parsed.sort((a, b) => b.ts - a.ts);
  const seenTitles = new Set<string>();
  const seenUrls = new Set<string>();
  const result: MarketNewsItem[] = [];
  for (const item of parsed) {
    const tKey = normalizeTitleKey(item.title);
    if (seenUrls.has(item.url) || seenTitles.has(tKey)) continue;
    seenUrls.add(item.url);
    seenTitles.add(tKey);
    result.push({
      title: item.title,
      url: item.url,
      source: item.source,
      publishedAt: item.publishedAt,
    });
    if (result.length >= limit) break;
  }
  return result;
}

async function fetchRssWindow(
  query: string,
  whenWindow: '1d' | '3d' | '7d',
  locale: 'pt' | 'en',
  limit: number,
  maxAgeHours: number
): Promise<MarketNewsItem[]> {
  const fullQuery = `${query} when:${whenWindow}`;
  const localeParams =
    locale === 'en' ? 'hl=en-US&gl=US&ceid=US:en' : 'hl=pt-BR&gl=BR&ceid=BR:pt-419';
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(fullQuery)}&${localeParams}`;
  const res = await fetch(rssUrl, {
    signal: AbortSignal.timeout(4500),
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; AtlasClubIntelligence/1.0)',
      Accept: 'application/rss+xml, application/xml, text/xml',
    },
  });
  if (!res.ok) return [];
  const xml = await res.text();
  return parseRssItems(xml, limit, maxAgeHours);
}

async function fetchLiveFinancialNews(query: string, limit = 6): Promise<MarketNewsItem[]> {
  const cacheKey = `${query.toLowerCase().trim()}::${limit}`;
  const cached = newsCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 2 * 60_000) {
    return cached.items;
  }

  try {
    // 1. Try breaking news from the last 24h in pt-BR
    let collected = await fetchRssWindow(query, '1d', 'pt', limit * 2, 24);

    // 2. Widen to 72h if fewer than requested
    if (collected.length < limit) {
      const older = await fetchRssWindow(query, '3d', 'pt', limit * 2, 72);
      collected = [...collected, ...older];
    }

    // 3. Widen to 7d (or US international EN breaking news) only if still sparse
    if (collected.length < Math.min(3, limit)) {
      const [weekPt, dayEn] = await Promise.all([
        fetchRssWindow(query, '7d', 'pt', limit * 2, 168),
        fetchRssWindow(query, '1d', 'en', limit * 2, 36),
      ]);
      collected = [...collected, ...dayEn, ...weekPt];
    }

    // Final sort newest-first & dedup
    collected.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    const seenUrls = new Set<string>();
    const seenTitles = new Set<string>();
    const items: MarketNewsItem[] = [];
    for (const item of collected) {
      const tKey = normalizeTitleKey(item.title);
      if (seenUrls.has(item.url) || seenTitles.has(tKey)) continue;
      seenUrls.add(item.url);
      seenTitles.add(tKey);
      items.push(item);
      if (items.length >= limit) break;
    }

    if (items.length > 0) {
      newsCache.set(cacheKey, { items, fetchedAt: Date.now() });
    }
    return items.length > 0 ? items : cached?.items ?? [];
  } catch {
    return cached?.items ?? [];
  }
}

const DEFAULT_INTL_NEWS_QUERY =
  '(Wall Street OR Nasdaq OR "S&P 500" OR "Federal Reserve" OR Bitcoin OR ouro OR euro)';

function getNewsQueryForAsset(symbol: string, displayName: string): string {
  switch (symbol) {
    case 'BTC/USD':
      return '(bitcoin OR BTC) (mercado OR ETF OR preco)';
    case 'ETH/USD':
      return '(ethereum OR ETH) (cripto OR preco OR ETF)';
    case 'SOL/USD':
      return 'solana criptomoeda';
    case 'BNB/USD':
      return 'binance BNB criptomoeda';
    case 'XAU/USD':
      return '(ouro OR XAUUSD OR gold) (cotacao OR Federal Reserve OR juros)';
    case 'EUR/USD':
      return '(EURUSD OR euro dolar) (BCE OR Federal Reserve OR cambio)';
    case 'GBP/USD':
      return '(GBPUSD OR libra esterlina) cambio dolar';
    case 'USD/JPY':
      return '(USDJPY OR iene japones) (BoJ OR dolar)';
    case 'S&P 500':
      return '"S&P 500" Wall Street';
    case 'NASDAQ':
      return 'Nasdaq Wall Street tecnologia';
    default:
      return `"${displayName}" OR ${symbol}`;
  }
}

// Live News endpoint for Dashboard & Reports
app.get('/api/market/news', async (req, res) => {
  const q = String(req.query.q || DEFAULT_INTL_NEWS_QUERY).trim().slice(0, 140);
  const limit = Math.min(10, Math.max(2, Number(req.query.limit || 6)));
  const items = await fetchLiveFinancialNews(q, limit);
  res.json({ items, query: q, updatedAt: new Date().toISOString() });
});

// --- Clean Gemini Error Parser (no giant raw data$ SDK dumps) ---
function formatGeminiError(err: unknown): { status: number; message: string; code: string } {
  const obj = err as {
    statusCode?: number;
    status?: number;
    body?: string;
    message?: string;
    error?: { message?: string; code?: string };
    data$?: { error?: { message?: string; code?: string } };
  };
  let status = Number(obj?.statusCode || obj?.status || 500);
  if (!Number.isFinite(status) || status < 400 || status > 599) status = 500;

  let code = String(obj?.error?.code || obj?.data$?.error?.code || '');
  let detail = String(obj?.error?.message || obj?.data$?.error?.message || obj?.message || '');

  if (obj?.body && typeof obj.body === 'string') {
    try {
      const parsed = JSON.parse(obj.body) as { error?: { message?: string; code?: string } };
      if (parsed?.error?.code) code = parsed.error.code;
      if (parsed?.error?.message) detail = parsed.error.message;
    } catch {
      // ignore non-json body
    }
  }

  const lower = `${code} ${detail}`.toLowerCase();
  if (status === 429 || lower.includes('too_many_requests') || lower.includes('rate limit') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'quota_exceeded',
      message:
        'Limite diário de requisições da IA atingido no plano gratuito. Aguarde a renovação da cota ou configure uma chave com faturamento em Settings > Secrets.',
    };
  }
  if (status === 403 || status === 401 || lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
    return {
      status: 403,
      code: 'auth_error',
      message:
        'Chave de API inválida ou sem permissão. Verifique a chave configurada em Settings > Secrets.',
    };
  }
  return {
    status: 502,
    code: code || 'upstream_error',
    message: 'Não foi possível concluir a análise no momento. Tente novamente em alguns instantes.',
  };
}

const PRIMARY_AI_MODEL = 'gemini-3.5-flash-lite';

function normalizeTradeLevels(
  livePrice: number,
  decimals: number,
  bias: SignalDirection,
  rawEntry?: number,
  rawStop?: number,
  rawTp1?: number,
  rawTp2?: number
) {
  const safePrice = livePrice > 0 ? livePrice : 1;
  const nearLive = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) && n > safePrice * 0.7 && n < safePrice * 1.3 ? n : null;
  };
  const isSell = bias === 'VENDA';
  const entry = nearLive(rawEntry) ?? safePrice;
  const stopCandidate = nearLive(rawStop);
  const tp1Candidate = nearLive(rawTp1);
  const tp2Candidate = nearLive(rawTp2);

  const stop =
    stopCandidate !== null && (isSell ? stopCandidate > entry : stopCandidate < entry)
      ? stopCandidate
      : isSell
      ? entry * 1.028
      : entry * 0.972;
  const risk = Math.abs(entry - stop) || entry * 0.02;

  const tp1 =
    tp1Candidate !== null && (isSell ? tp1Candidate < entry : tp1Candidate > entry)
      ? tp1Candidate
      : isSell
      ? entry - risk * 1.5
      : entry + risk * 1.5;

  const tp2 =
    tp2Candidate !== null && (isSell ? tp2Candidate < tp1 : tp2Candidate > tp1)
      ? tp2Candidate
      : isSell
      ? entry - risk * 2.4
      : entry + risk * 2.4;

  return {
    suggestedEntry: Number(entry.toFixed(decimals)),
    suggestedStop: Number(stop.toFixed(decimals)),
    suggestedTarget1: Number(tp1.toFixed(decimals)),
    suggestedTarget2: Number(tp2.toFixed(decimals)),
  };
}

// --- Server-Side Gemini Intelligence Routes ---
app.post('/api/intelligence/analyze-asset', async (req, res) => {
  if (!ai) {
    res.status(503).json({
      error: 'Serviço de inteligência não configurado. Adicione a GEMINI_API_KEY em Settings > Secrets.',
    });
    return;
  }

  const symbol = String(req.body?.symbol || '').trim();
  const forceRefresh = Boolean(req.body?.force);
  await refreshMarketQuotes(false);
  const asset = findAnyAsset(symbol);
  if (!asset) {
    res.status(400).json({ error: 'Ativo inválido para análise.' });
    return;
  }

  const cachedAnalysis = analysisCache.get(asset.symbol.toUpperCase());
  if (!forceRefresh && cachedAnalysis && Date.now() - cachedAnalysis.fetchedAt < 10 * 60_000) {
    res.json(cachedAnalysis.data);
    return;
  }

  try {
    const today = new Date().toLocaleDateString('pt-BR');
    const newsItems = await fetchLiveFinancialNews(
      getNewsQueryForAsset(asset.symbol, asset.displayName),
      6
    );
    const newsDigest =
      newsItems.length > 0
        ? newsItems
            .map(
              (n, i) =>
                `${i + 1}. "${n.title}" (${n.source}, ${new Date(n.publishedAt).toLocaleDateString('pt-BR')})`
            )
            .join('\n')
        : 'Nenhuma manchete específica retornada agora; baseie a análise nos dados de preço, liquidez e consenso do painel.';

    const prompt = `Você é a mesa de inteligência institucional do Atlas Club Intelligence (hoje: ${today}).
Analise o ativo ${asset.symbol} (${asset.displayName}, classe: ${asset.assetClass}) usando os dados reais abaixo:
- Preço atual: ${asset.price} ${asset.currency}
- Variação 24h: ${asset.change24hPct >= 0 ? '+' : ''}${asset.change24hPct}%
- Máxima 24h: ${asset.high24h} | Mínima 24h: ${asset.low24h}
- Consenso real: ${asset.consensusScore}% (${asset.consensusBias}, ${asset.sourcesAgreeing} favoráveis, ${asset.sourcesNeutral} neutros, ${asset.sourcesDiverging} divergentes — ${asset.technicals?.consensusKind === 'analistas' ? `${asset.technicals.analystTotal} analistas Wall St.` : '20 indicadores técnicos TradingView'})
${asset.technicals?.rsi != null ? `- RSI(14): ${asset.technicals.rsi} | ADX(14): ${asset.technicals.adx ?? 'N/D'} | SMA200: ${asset.technicals.sma200 ?? 'N/D'} | EMA50: ${asset.technicals.ema50 ?? 'N/D'}` : ''}
${asset.technicals?.targetMeanPrice ? `- Alvo médio Wall Street: ${asset.technicals.targetMeanPrice} (faixa ${asset.technicals.targetLowPrice ?? 'N/D'} - ${asset.technicals.targetHighPrice ?? 'N/D'})` : ''}
- Pressão compradora real/fluxo: ${asset.buyPressurePct}%
- Volatilidade: ${asset.volatility} | Fonte de preço: ${asset.source}

Manchetes reais recentes coletadas agora:
${newsDigest}

Produza a análise objetiva em português do Brasil seguindo o schema JSON obrigatório.
Regras:
- Ancore entry/stop/targets estritamente ao redor do preço atual ${asset.price}.
- Se COMPRA: suggestedStop < suggestedEntry < suggestedTarget1 < suggestedTarget2.
- Se VENDA: suggestedStop > suggestedEntry > suggestedTarget1 > suggestedTarget2.
- Cite fatos das manchetes reais quando presentes. Sem promessa de lucro garantido.`;

    const interaction = await ai.interactions.create({
      model: PRIMARY_AI_MODEL,
      input: prompt,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            bias: { type: 'string', enum: ['COMPRA', 'VENDA', 'NEUTRO'] },
            convictionPct: { type: 'integer' },
            headline: { type: 'string' },
            executiveSummary: { type: 'string' },
            institutionalThesis: { type: 'string' },
            macroCatalysts: { type: 'array', items: { type: 'string' } },
            keyRisks: { type: 'array', items: { type: 'string' } },
            suggestedEntry: { type: 'number' },
            suggestedStop: { type: 'number' },
            suggestedTarget1: { type: 'number' },
            suggestedTarget2: { type: 'number' },
            timeframe: { type: 'string' },
          },
          required: [
            'bias',
            'convictionPct',
            'headline',
            'executiveSummary',
            'institutionalThesis',
            'macroCatalysts',
            'keyRisks',
            'suggestedEntry',
            'suggestedStop',
            'suggestedTarget1',
            'suggestedTarget2',
            'timeframe',
          ],
        },
      },
      store: false,
    });

    const parsed = safeParseJsonBlock<Partial<AssetAIAnalysis>>(interaction.output_text);
    const sources: GroundedSource[] = newsItems.map((n) => ({
      title: `${n.title} — ${n.source}`,
      url: n.url,
    }));

    if (!parsed || !parsed.headline || !parsed.executiveSummary) {
      res.status(502).json({
        error: 'Não foi possível estruturar a análise institucional no momento. Tente novamente.',
      });
      return;
    }

    const bias = sanitizeDirection(parsed.bias);
    const levels = normalizeTradeLevels(
      asset.price,
      asset.decimals,
      bias,
      parsed.suggestedEntry,
      parsed.suggestedStop,
      parsed.suggestedTarget1,
      parsed.suggestedTarget2
    );

    const analysis: AssetAIAnalysis = {
      symbol: asset.symbol,
      generatedAt: new Date().toISOString(),
      bias,
      convictionPct: Math.min(95, Math.max(50, Math.round(Number(parsed.convictionPct || asset.consensusScore)))),
      headline: String(parsed.headline).slice(0, 120),
      executiveSummary: String(parsed.executiveSummary).slice(0, 500),
      institutionalThesis: String(parsed.institutionalThesis || parsed.executiveSummary).slice(0, 1000),
      macroCatalysts: Array.isArray(parsed.macroCatalysts)
        ? parsed.macroCatalysts.map((s) => String(s).slice(0, 180)).slice(0, 4)
        : [],
      keyRisks: Array.isArray(parsed.keyRisks)
        ? parsed.keyRisks.map((s) => String(s).slice(0, 180)).slice(0, 3)
        : [],
      ...levels,
      timeframe: String(parsed.timeframe || 'H4 / Swing').slice(0, 40),
      sources,
    };

    analysisCache.set(asset.symbol.toUpperCase(), { data: analysis, fetchedAt: Date.now() });
    res.json(analysis);
  } catch (err) {
    const clean = formatGeminiError(err);
    console.warn(`[AI analyze-asset] ${clean.status} ${clean.code}: ${clean.message}`);
    res.status(clean.status).json({ error: clean.message, code: clean.code });
  }
});

const DAILY_REPORT_MAX_AGE_MS = 30 * 60_000;

function isReportFresh(report: DailyReport | undefined, maxAgeMs = DAILY_REPORT_MAX_AGE_MS): boolean {
  if (!report || !report.isLiveGenerated) return false;
  const createdMs = Date.parse(report.createdAt);
  if (!Number.isFinite(createdMs)) return false;
  const todayIso = new Date().toISOString().slice(0, 10);
  return report.date === todayIso && Date.now() - createdMs < maxAgeMs;
}

function selectDailyReportSnapshotAssets(assets: MarketAsset[]): MarketAsset[] {
  const prioritySymbols = [
    'BTC/USD',
    'ETH/USD',
    'SOL/USD',
    'XAU/USD',
    'WTI/USD',
    'EUR/USD',
    'USD/JPY',
    'GBP/USD',
    'S&P 500',
    'NASDAQ',
    'NVDA',
    'MSFT',
    'AAPL',
    'SPY',
  ];
  const bySymbol = new Map(assets.map((a) => [a.symbol.toUpperCase(), a]));
  const picked: MarketAsset[] = [];
  for (const sym of prioritySymbols) {
    const found = bySymbol.get(sym.toUpperCase());
    if (found) picked.push(found);
  }
  if (picked.length < 10) {
    for (const asset of assets) {
      if (!picked.some((p) => p.symbol === asset.symbol)) {
        picked.push(asset);
        if (picked.length >= 14) break;
      }
    }
  }
  return picked;
}

async function generateDailyReportInternal(): Promise<DailyReport> {
  if (!ai) {
    throw Object.assign(
      new Error('Serviço de geração de relatórios não configurado. Adicione a GEMINI_API_KEY em Settings > Secrets.'),
      { status: 503, code: 'AI_NOT_CONFIGURED' }
    );
  }

  if (dailyReportInFlight) {
    const existing = await dailyReportInFlight;
    if (existing) return existing;
  }

  const runner = (async (): Promise<DailyReport> => {
    const [{ assets, fearGreed }, macroNews, cryptoNews] = await Promise.all([
      refreshMarketQuotes(false, true),
      fetchLiveFinancialNews(
        '(Wall Street OR Nasdaq OR "S&P 500" OR "Federal Reserve" OR ouro OR euro)',
        4
      ),
      fetchLiveFinancialNews('(bitcoin OR ethereum OR criptomoedas) (ETF OR preco OR mercado)', 3),
    ]);

    const combinedNews = [...macroNews, ...cryptoNews]
      .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
      .filter((item, idx, arr) => arr.findIndex((x) => x.url === item.url) === idx)
      .slice(0, 6);

    const snapshotAssets = selectDailyReportSnapshotAssets(assets);
    const snapshot = snapshotAssets
      .map(
        (a) =>
          `${a.symbol}: ${a.price} ${a.currency} (${a.change24hPct >= 0 ? '+' : ''}${a.change24hPct}%, consenso ${a.consensusScore}% ${a.consensusBias})`
      )
      .join(' | ');
    const newsDigest =
      combinedNews.length > 0
        ? combinedNews
            .map(
              (n, i) =>
                `${i + 1}. "${n.title}" (${n.source}, ${new Date(n.publishedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})`
            )
            .join('\n')
        : 'Baseie-se nos preços ao vivo e no consenso institucional do painel.';
    const now = new Date();
    const today = now.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const timeBr = now.toLocaleTimeString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
    });
    const fearGreedLine = fearGreed
      ? `Índice Fear & Greed Cripto: ${fearGreed.value}/100 (${fearGreed.classificationPt})`
      : '';

    const prompt = `Você é o estrategista-chefe do Atlas Club Intelligence.
Gere o Briefing em Tempo Real de Liquidez Institucional atualizado agora (${today} às ${timeBr}, horário de Brasília) em português do Brasil com base nos preços ao vivo e manchetes reais coletadas neste momento.

Cotações ao vivo do painel:
${snapshot}
${fearGreedLine}

Manchetes reais de mercado:
${newsDigest}

Siga rigorosamente o schema JSON solicitado. Use tom institucional, direto e realista (sem prometer lucro garantido). Sempre cite preços exatos das cotações ao vivo acima.`;

    const interaction = await ai.interactions.create({
      model: PRIMARY_AI_MODEL,
      input: prompt,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            sentiment: { type: 'string', enum: ['Risk-On', 'Risk-Off', 'Misto / Cauteloso'] },
            executiveSummary: { type: 'string' },
            liquidityAnalysis: { type: 'string' },
            institutionalFlows: { type: 'array', items: { type: 'string' } },
            volatilityAlerts: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  time: { type: 'string' },
                  event: { type: 'string' },
                  region: { type: 'string' },
                  impact: { type: 'string', enum: ['Alto', 'Médio'] },
                },
                required: ['time', 'event', 'region', 'impact'],
              },
            },
            topIdeas: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  symbol: { type: 'string' },
                  bias: { type: 'string', enum: ['COMPRA', 'VENDA', 'NEUTRO'] },
                  note: { type: 'string' },
                },
                required: ['symbol', 'bias', 'note'],
              },
            },
          },
          required: [
            'title',
            'sentiment',
            'executiveSummary',
            'liquidityAnalysis',
            'institutionalFlows',
            'volatilityAlerts',
            'topIdeas',
          ],
        },
      },
      store: false,
    });

    const parsed = safeParseJsonBlock<Partial<DailyReport>>(interaction.output_text);
    const sources: GroundedSource[] = combinedNews.map((n) => ({
      title: `${n.title} — ${n.source}`,
      url: n.url,
    }));

    if (!parsed || !parsed.executiveSummary) {
      throw Object.assign(new Error('Falha ao estruturar o briefing diário. Tente novamente.'), {
        status: 502,
        code: 'PARSE_ERROR',
      });
    }

    const sentimentVal =
      parsed.sentiment === 'Risk-On' || parsed.sentiment === 'Risk-Off'
        ? parsed.sentiment
        : 'Misto / Cauteloso';

    const todayIso = now.toISOString().slice(0, 10);
    const report: DailyReport = {
      id: `rep-${Date.now()}`,
      date: todayIso,
      title: String(parsed.title || `Briefing Institucional de Liquidez — ${today}`).slice(0, 140),
      sentiment: sentimentVal,
      executiveSummary: String(parsed.executiveSummary).slice(0, 900),
      liquidityAnalysis: String(parsed.liquidityAnalysis || '').slice(0, 1200),
      institutionalFlows: Array.isArray(parsed.institutionalFlows)
        ? parsed.institutionalFlows.map((s) => String(s).slice(0, 220)).slice(0, 6)
        : [],
      volatilityAlerts: Array.isArray(parsed.volatilityAlerts)
        ? parsed.volatilityAlerts
            .map((v) => ({
              time: String(v?.time || 'A confirmar').slice(0, 24),
              event: String(v?.event || '').slice(0, 140),
              region: String(v?.region || 'Global').slice(0, 16),
              impact: (v?.impact === 'Alto' ? 'Alto' : 'Médio') as 'Alto' | 'Médio',
            }))
            .slice(0, 6)
        : [],
      topIdeas: Array.isArray(parsed.topIdeas)
        ? parsed.topIdeas
            .map((idea) => ({
              symbol: String(idea?.symbol || '').slice(0, 20),
              bias: sanitizeDirection(idea?.bias),
              note: String(idea?.note || '').slice(0, 200),
            }))
            .slice(0, 4)
        : [],
      sources,
      createdAt: now.toISOString(),
      isLiveGenerated: true,
    };

    // Replace today's previous live edition so the archive stays clean (one live edition per day)
    // while issuing a fresh id so SSE listeners always update in place.
    const olderReports = store.reports.filter(
      (r) => !(r.date === todayIso && r.isLiveGenerated)
    );
    store.reports = [report, ...olderReports].slice(0, 25);
    saveStore();
    broadcastSse('report', report);
    return report;
  })();

  dailyReportInFlight = runner.catch(() => null);
  try {
    const result = await runner;
    lastReportFailureAt = 0;
    return result;
  } catch (err) {
    lastReportFailureAt = Date.now();
    throw err;
  } finally {
    dailyReportInFlight = null;
  }
}

async function ensureDailyReportCurrent(): Promise<void> {
  if (!ai) return;
  const latest = store.reports[0];
  if (isReportFresh(latest)) return;
  if (lastReportFailureAt > 0 && Date.now() - lastReportFailureAt < 5 * 60_000) return;
  try {
    await generateDailyReportInternal();
  } catch (err) {
    const clean = formatGeminiError(err);
    console.warn(`[Auto daily-report] ${clean.status} ${clean.code}: ${clean.message}`);
  }
}

app.post('/api/intelligence/daily-report', async (req, res) => {
  const force = Boolean(req.body?.force || req.query.force === '1');
  const latest = store.reports[0];
  // Guard against accidental spam: even forced refreshes respect a 60s cooldown
  const minCooldownMs = force ? 60_000 : DAILY_REPORT_MAX_AGE_MS;
  if (isReportFresh(latest, minCooldownMs)) {
    res.status(200).json(latest);
    return;
  }
  try {
    const report = await generateDailyReportInternal();
    res.status(201).json(report);
  } catch (err) {
    const maybe = err as { status?: number; code?: string; message?: string };
    if (maybe.status && maybe.code && maybe.message) {
      res.status(maybe.status).json({ error: maybe.message, code: maybe.code });
      return;
    }
    const clean = formatGeminiError(err);
    console.warn(`[AI daily-report] ${clean.status} ${clean.code}: ${clean.message}`);
    res.status(clean.status).json({ error: clean.message, code: clean.code });
  }
});

app.post('/api/intelligence/concierge-chat', async (req, res) => {
  if (!ai) {
    res.status(503).json({
      error: 'A Luna (Analista IA 24/7) não está disponível no momento. Abra um chamado humano na aba Meus Chamados.',
    });
    return;
  }

  const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const profile = req.body?.profile || {};
  const signalContext = req.body?.signalContext ? String(req.body.signalContext) : '';
  const latestUserText = messages.length > 0 ? String(messages[messages.length - 1]?.content || '').trim() : '';

  if (!latestUserText) {
    res.status(400).json({ error: 'Mensagem vazia.' });
    return;
  }

  try {
    const bankroll = Number(profile.bankroll || 10000);
    const currency = profile.currency === 'BRL' ? 'BRL' : 'USD';
    const riskPct = Number(profile.riskPerTradePct || 1);
    const maxRiskAmount = (bankroll * riskPct) / 100;
    const activeSignalsSummary = store.signals
      .slice(0, 5)
      .map(
        (s) =>
          `${s.symbol} (${s.direction}, entrada ${s.entryPrice}, stop ${s.stopLoss}, TP1 ${s.tp1}, consenso ${s.consensusPct}%)`
      )
      .join('; ');

    const historyText = messages
      .slice(-8)
      .map((m: { role?: string; content?: string }) =>
        `${m.role === 'assistant' ? 'Luna' : 'Cliente'}: ${String(m.content || '').slice(0, 800)}`
      )
      .join('\n');

    const systemInstruction = `Você é Luna, a Analista IA 24/7 e Estrategista do Atlas Club Intelligence.
Responda sempre em português do Brasil, no feminino quando se referir a si mesma, de forma objetiva, calma, acolhedora e institucional (sem hype, sem promessas de lucro garantido, sem jargão exagerado).
Você ajuda clientes reais a:
1. Validar ordens antes de executar na corretora (checando risco/retorno, stop técnico e tamanho da posição).
2. Ajustar a Trava de Risco de acordo com a banca do cliente.
3. Explicar o consenso institucional e o funcionamento da plataforma.
4. Resolver dúvidas sobre os 7 dias grátis, corretoras parceiras e cancelamento sem burocracia.

Contexto atual do cliente:
- Nome: ${String(profile.name || 'Membro')}
- Banca declarada: ${currency === 'BRL' ? 'R$' : 'US$'} ${bankroll.toLocaleString('pt-BR')}
- Risco máximo por operação: ${riskPct}% (${currency === 'BRL' ? 'R$' : 'US$'} ${maxRiskAmount.toFixed(2)})
- Nível: ${String(profile.experienceLevel || 'Intermediário')}
- Sinais ativos na mesa: ${activeSignalsSummary}
${signalContext ? `- Contexto específico da ordem selecionada: ${signalContext}` : ''}

Use parágrafos curtos e listas simples com hífen quando útil. Termine sempre com uma orientação prática clara.`;

    const interaction = await ai.interactions.create({
      model: PRIMARY_AI_MODEL,
      system_instruction: systemInstruction,
      input: historyText,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      res.status(502).json({ error: 'Resposta vazia da Luna. Tente enviar novamente.' });
      return;
    }

    res.json({
      reply,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    const clean = formatGeminiError(err);
    console.warn(`[AI concierge-chat] ${clean.status} ${clean.code}: ${clean.message}`);
    res.status(clean.status).json({ error: clean.message, code: clean.code });
  }
});

// Vite dev middleware vs static production build
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Atlas Club Intelligence server running on http://localhost:${PORT}`);
    // Pre-warm live market quotes immediately
    refreshMarketQuotes(true)
      .then(() => {
        // Silently ensure today's live daily briefing exists after initial quotes warm up
        setTimeout(() => {
          ensureDailyReportCurrent().catch(() => {});
        }, 4000);
      })
      .catch(() => {});

    // Real-time background quote + order book pressure loop (pushes SSE to all connected browsers)
    setInterval(async () => {
      if (quoteStreamClients.size === 0) return;
      try {
        const snapshot = await refreshMarketQuotes(false, true);
        broadcastSse('quotes', snapshot);
      } catch {
        // Next tick retries cleanly
      }
    }, 12_000);

    // Periodic automatic daily briefing freshness check (every 5 minutes; regenerates after 30 min TTL)
    setInterval(() => {
      ensureDailyReportCurrent().catch(() => {});
    }, 5 * 60_000);
  });
}

startServer();
