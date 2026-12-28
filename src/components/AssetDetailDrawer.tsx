import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calculator,
  ExternalLink,
  HeadphonesIcon,
  Loader2,
  Minus,
  Star,
  X,
} from 'lucide-react';
import type {
  AssetAIAnalysis,
  AssetDetailResponse,
  LiveOrderBook,
  MarketAsset,
  SignalDirection,
} from '../types';
import {
  formatConsensusIndex,
  getConsensusBreakdown,
  getConsensusIndex,
  getConsensusTier,
  getTierStyles,
} from '../utils/consensus';
import { formatCompactUsd, formatPrice } from '../utils/format';
import { AssetLogo } from './AssetLogo';

type AssetDetailDrawerProps = {
  asset: MarketAsset | null;
  isFavorite: boolean;
  onToggleFavorite: (symbol: string) => void;
  onClose: () => void;
  onOpenCalculator: (preset: {
    symbol: string;
    direction: 'COMPRA' | 'VENDA';
    entryPrice: number;
    stopLoss: number;
    targetPrice: number;
  }) => void;
  onValidateWithConcierge: (context: string, symbol: string) => void;
  onPublishAsSignal: (analysis: AssetAIAnalysis, asset: MarketAsset) => void;
};

function DirectionLabel({ dir }: { dir: SignalDirection }) {
  if (dir === 'COMPRA') {
    return (
      <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
        <ArrowUpRight className="w-3.5 h-3.5" />
        Compra
      </span>
    );
  }
  if (dir === 'VENDA') {
    return (
      <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
        <ArrowDownRight className="w-3.5 h-3.5" />
        Venda
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
      <Minus className="w-3.5 h-3.5" />
      Neutro
    </span>
  );
}

export function AssetDetailDrawer({
  asset,
  isFavorite,
  onToggleFavorite,
  onClose,
  onOpenCalculator,
  onValidateWithConcierge,
  onPublishAsSignal,
}: AssetDetailDrawerProps) {
  const [range, setRange] = useState<'1D' | '7D' | '30D' | '90D'>('7D');
  const [detail, setDetail] = useState<AssetDetailResponse | null>(null);
  const [loadingChart, setLoadingChart] = useState(false);

  const [liveBook, setLiveBook] = useState<LiveOrderBook | null>(null);
  const [livePrice, setLivePrice] = useState<number | null>(null);

  const [analysis, setAnalysis] = useState<AssetAIAnalysis | null>(null);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [analysisError, setAnalysisError] = useState('');

  useEffect(() => {
    setAnalysis(null);
    setAnalysisError('');
    setLiveBook(null);
    setLivePrice(null);
  }, [asset?.symbol]);

  // Fetch chart history on open/range change and silently auto-refresh every 60s
  useEffect(() => {
    if (!asset) return;
    let cancelled = false;
    const symbol = asset.symbol;

    const loadDetail = (showSpinner: boolean) => {
      if (showSpinner) setLoadingChart(true);
      fetch(`/api/market/asset/${encodeURIComponent(symbol)}?range=${range}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Falha ao carregar histórico'))))
        .then((data: AssetDetailResponse) => {
          if (!cancelled) {
            setDetail(data);
            if (data.orderBook) setLiveBook(data.orderBook);
          }
        })
        .catch(() => {
          if (!cancelled && showSpinner) setDetail(null);
        })
        .finally(() => {
          if (!cancelled && showSpinner) setLoadingChart(false);
        });
    };

    loadDetail(true);
    const chartTimer = setInterval(() => loadDetail(false), 60_000);
    return () => {
      cancelled = true;
      clearInterval(chartTimer);
    };
  }, [asset?.symbol, range]);

  // Live SSE order book stream (Coinbase + KuCoin aggregated L2 for crypto; truthful live price tick for others)
  useEffect(() => {
    if (!asset) return;
    const es = new EventSource(`/api/stream/orderbook/${encodeURIComponent(asset.symbol)}`);

    const onOrderBook = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data) as {
          orderBook?: LiveOrderBook | null;
          price?: number;
        };
        if (data.orderBook) setLiveBook(data.orderBook);
        if (typeof data.price === 'number' && Number.isFinite(data.price) && data.price > 0) {
          setLivePrice(data.price);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    es.addEventListener('orderbook', onOrderBook);
    return () => {
      es.removeEventListener('orderbook', onOrderBook);
      es.close();
    };
  }, [asset?.symbol]);

  useEffect(() => {
    if (!asset) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [asset, onClose]);

  if (!asset) return null;

  const runLiveAnalysis = async () => {
    setLoadingAnalysis(true);
    setAnalysisError('');
    try {
      const res = await fetch('/api/intelligence/analyze-asset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: asset.symbol }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Não foi possível concluir a análise.');
      }
      setAnalysis(data as AssetAIAnalysis);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Erro ao consultar inteligência.');
    } finally {
      setLoadingAnalysis(false);
    }
  };

  const displayPrice = livePrice ?? asset.price;
  const chartPositive = (asset.change24hPct ?? 0) >= 0;
  const strokeColor = chartPositive ? '#22C55E' : '#EF4444';
  const activeBook = liveBook ?? detail?.orderBook ?? null;
  const buyPct = activeBook?.buyPressurePct ?? asset.buyPressurePct;

  const defaultEntry = analysis?.suggestedEntry ?? displayPrice;
  const defaultDir: 'COMPRA' | 'VENDA' =
    analysis?.bias === 'VENDA' || asset.consensusBias === 'VENDA' ? 'VENDA' : 'COMPRA';
  const defaultStop =
    analysis?.suggestedStop ??
    (defaultDir === 'COMPRA' ? displayPrice * 0.97 : displayPrice * 1.03);
  const defaultTarget =
    analysis?.suggestedTarget1 ??
    (defaultDir === 'COMPRA' ? displayPrice * 1.05 : displayPrice * 0.95);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-xl h-full bg-[#0F0F12] border-l border-white/10 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-white/[0.08] flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3.5 min-w-0">
            <AssetLogo asset={asset} size="lg" className="mt-0.5" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 mb-1">
                <span>{asset.sectorLabel || asset.assetClass}</span>
                <span>·</span>
                <span>{asset.source}</span>
              </div>
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <h2 className="text-xl font-semibold text-zinc-100">{asset.symbol}</h2>
                <span className="text-sm text-zinc-400 truncate">{asset.displayName}</span>
              </div>
              <div className="flex items-baseline gap-3 mt-1.5 font-mono tabular-nums">
                <span className="text-2xl font-semibold text-zinc-100">
                  {formatPrice(displayPrice, asset.currency, asset.decimals)}
                </span>
                <span className={`text-sm font-medium ${chartPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {chartPositive ? '+' : ''}
                  {asset.change24hPct.toFixed(2)}%
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleFavorite(asset.symbol)}
              aria-label={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
              className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                isFavorite
                  ? 'border-yellow-400/50 text-yellow-400 bg-yellow-400/10'
                  : 'border-white/10 text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Star className={`w-4 h-4 ${isFavorite ? 'fill-yellow-400' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar detalhes"
              className="p-2 rounded-lg border border-white/10 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Range switcher + Chart */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-400">Histórico de preço</span>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#16161B] border border-white/[0.07]">
                {(['1D', '7D', '30D', '90D'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors cursor-pointer ${
                      range === r ? 'bg-yellow-400 text-[#0A0A0B] font-semibold' : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-52 w-full bg-[#131317] border border-white/[0.07] rounded-xl p-3">
              {loadingChart ? (
                <div className="h-full flex items-center justify-center text-xs text-zinc-500 gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Carregando série histórica...
                </div>
              ) : detail && detail.points.length > 1 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={detail.points} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id={`grad-${asset.symbol.replace(/[^a-zA-Z0-9]/g, '')}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={strokeColor} stopOpacity={0.25} />
                        <stop offset="95%" stopColor={strokeColor} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: '#71717A' }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 10, fill: '#71717A' }}
                      axisLine={false}
                      tickLine={false}
                      width={58}
                      tickFormatter={(v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: asset.decimals })}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#111114',
                        borderColor: 'rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                        fontFamily: 'Poppins, sans-serif',
                      }}
                      formatter={(value) => [
                        formatPrice(Number(value), asset.currency, asset.decimals),
                        asset.symbol,
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="price"
                      stroke={strokeColor}
                      strokeWidth={2}
                      fill={`url(#grad-${asset.symbol.replace(/[^a-zA-Z0-9]/g, '')})`}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-zinc-500">
                  Série histórica indisponível para este período.
                </div>
              )}
            </div>
          </div>

          {/* Stats strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-white/[0.07]">
            <div>
              <p className="text-[11px] text-zinc-500">Máxima 24h</p>
              <p className="text-xs font-mono tabular-nums text-zinc-200 mt-1">
                {formatPrice(asset.high24h, asset.currency, asset.decimals)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500">Mínima 24h</p>
              <p className="text-xs font-mono tabular-nums text-zinc-200 mt-1">
                {formatPrice(asset.low24h, asset.currency, asset.decimals)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500">Volume 24h</p>
              <p className="text-xs font-mono tabular-nums text-zinc-200 mt-1">
                {formatCompactUsd(asset.volume24hUsd)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500">Consenso</p>
              <p className="text-xs font-mono tabular-nums text-yellow-400 mt-1">
                {asset.consensusScore}% · <DirectionLabel dir={asset.consensusBias} />
              </p>
            </div>
          </div>

          {/* 24h Range Position + Consensus Index 3-Bar Breakdown */}
          {(() => {
            const idx = getConsensusIndex(asset.consensusScore);
            const tier = getConsensusTier(idx);
            const st = getTierStyles(tier);
            const br = getConsensusBreakdown(asset);
            return (
              <div className="p-4 rounded-xl bg-[#131317] border border-white/[0.07] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                    {br.kind === 'analistas'
                      ? `Consenso Wall St. (${br.unitLabel})`
                      : `Consenso Técnico ao Vivo (${br.unitLabel})`}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border font-mono text-xs font-bold tabular-nums ${st.badgeBg} ${st.badgeText} ${st.badgeBorder}`}
                  >
                    {formatConsensusIndex(idx)} · {tier.toUpperCase()}
                  </span>
                </div>
                <div className="space-y-1.5 font-mono tabular-nums text-[11px]">
                  <div className="grid grid-cols-[54px_1fr_64px] items-center gap-2">
                    <span className="text-emerald-400 font-semibold">COMPRA</span>
                    <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                      <div className="h-full bg-emerald-400" style={{ width: `${br.buyPct}%` }} />
                    </div>
                    <span className="text-right text-zinc-300">{br.buyCount} ({br.buyPct}%)</span>
                  </div>
                  <div className="grid grid-cols-[54px_1fr_64px] items-center gap-2">
                    <span className="text-amber-400 font-semibold">MANTER</span>
                    <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                      <div className="h-full bg-amber-400" style={{ width: `${br.holdPct}%` }} />
                    </div>
                    <span className="text-right text-zinc-400">{br.holdCount} ({br.holdPct}%)</span>
                  </div>
                  <div className="grid grid-cols-[54px_1fr_64px] items-center gap-2">
                    <span className="text-rose-400 font-semibold">VENDA</span>
                    <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                      <div className="h-full bg-rose-400" style={{ width: `${br.sellPct}%` }} />
                    </div>
                    <span className="text-right text-zinc-400">{br.sellCount} ({br.sellPct}%)</span>
                  </div>
                </div>
                {asset.technicals && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-white/[0.06] font-mono tabular-nums">
                    <div>
                      <p className="text-[10px] text-zinc-500 font-sans">RSI (14)</p>
                      <p className={`text-xs mt-0.5 ${
                        asset.technicals.rsi != null && asset.technicals.rsi < 35
                          ? 'text-emerald-400'
                          : asset.technicals.rsi != null && asset.technicals.rsi > 65
                          ? 'text-rose-400'
                          : 'text-zinc-200'
                      }`}>
                        {asset.technicals.rsi != null ? asset.technicals.rsi.toFixed(1) : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-zinc-500 font-sans">ADX (14)</p>
                      <p className="text-xs text-zinc-200 mt-0.5">
                        {asset.technicals.adx != null ? asset.technicals.adx.toFixed(1) : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-zinc-500 font-sans">EMA 50</p>
                      <p className="text-xs text-zinc-200 mt-0.5">
                        {asset.technicals.ema50 != null
                          ? formatPrice(asset.technicals.ema50, asset.currency, asset.decimals)
                          : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-zinc-500 font-sans">SMA 200</p>
                      <p className="text-xs text-zinc-200 mt-0.5">
                        {asset.technicals.sma200 != null
                          ? formatPrice(asset.technicals.sma200, asset.currency, asset.decimals)
                          : '—'}
                      </p>
                    </div>
                  </div>
                )}
                {asset.technicals?.targetMeanPrice && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06] text-[11px] font-mono tabular-nums">
                    <span className="text-zinc-400 font-sans">Preço-alvo médio Wall St.:</span>
                    <span className="text-emerald-400 font-semibold">
                      {formatPrice(asset.technicals.targetMeanPrice, asset.currency, asset.decimals)}
                      {asset.technicals.targetLowPrice && asset.technicals.targetHighPrice && (
                        <span className="text-zinc-500 font-normal ml-2">
                          (faixa {formatPrice(asset.technicals.targetLowPrice, asset.currency, asset.decimals)} – {formatPrice(asset.technicals.targetHighPrice, asset.currency, asset.decimals)})
                        </span>
                      )}
                    </span>
                  </div>
                )}
              </div>
            );
          })()}

          {/* 24h Range Position */}
          {asset.high24h > asset.low24h && (() => {
            const pct = Math.max(
              0,
              Math.min(100, ((asset.price - asset.low24h) / (asset.high24h - asset.low24h)) * 100)
            );
            return (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-zinc-500 font-mono tabular-nums">
                  <span>Suporte 24h: {formatPrice(asset.low24h, asset.currency, asset.decimals)}</span>
                  <span className="text-zinc-300 font-sans font-medium">Posição no range: {Math.round(pct)}%</span>
                  <span>Resistência 24h: {formatPrice(asset.high24h, asset.currency, asset.decimals)}</span>
                </div>
                <div className="relative h-1.5 w-full rounded-full bg-white/[0.08]">
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-yellow-400 border border-[#0F0F12]"
                    style={{ left: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })()}

          {/* Live L2 Order Book (Coinbase + KuCoin real-time SSE for crypto) OR truthful session flow for non-crypto */}
          {activeBook && activeBook.isRealExchangeBook ? (
            <div className="p-4 rounded-xl bg-[#131317] border border-white/[0.07] space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-zinc-100">
                    Livro de Ofertas em Tempo Real
                  </h3>
                  <p className="text-[11px] text-zinc-500 font-mono tabular-nums mt-0.5">
                    {activeBook.exchanges.join(' + ')} · Ao vivo{' '}
                    {new Date(activeBook.updatedAt).toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p className="text-[10px] text-zinc-500 uppercase">Spread</p>
                  <p className="text-xs text-zinc-200">
                    {formatPrice(activeBook.spread, asset.currency, Math.max(asset.decimals, 2))} ({activeBook.spreadPct.toFixed(3)}%)
                  </p>
                </div>
              </div>

              {/* Buy/Sell imbalance bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                  <span className="text-emerald-400 font-medium">
                    Compra {buyPct}% ({formatCompactUsd(activeBook.bidVolume)})
                  </span>
                  <span className="text-rose-400 font-medium">
                    ({formatCompactUsd(activeBook.askVolume)}) {100 - buyPct}% Venda
                  </span>
                </div>
                <div className="h-2 w-full rounded-full overflow-hidden flex bg-rose-500/40">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${buyPct}%` }}
                  />
                </div>
              </div>

              {/* Top 6 Bids vs Top 6 Asks ladder */}
              {(() => {
                const bids = activeBook.topBids.slice(0, 6);
                const asks = activeBook.topAsks.slice(0, 6);
                const maxBid = Math.max(...bids.map((b) => b.totalUsd), 1);
                const maxAsk = Math.max(...asks.map((a) => a.totalUsd), 1);
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 font-mono tabular-nums text-[11px]">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-zinc-500 px-1.5 pb-0.5 uppercase">
                        <span>Compra (Bid)</span>
                        <span>Total</span>
                      </div>
                      {bids.map((lvl, idx) => (
                        <div
                          key={`b-${idx}`}
                          className="relative flex items-center justify-between px-1.5 py-1 rounded overflow-hidden"
                        >
                          <div
                            className="absolute inset-y-0 right-0 bg-emerald-500/15 transition-all duration-300"
                            style={{ width: `${Math.min(100, (lvl.totalUsd / maxBid) * 100)}%` }}
                          />
                          <div className="relative flex items-center gap-1.5 min-w-0">
                            <span className="text-emerald-400 font-medium">
                              {formatPrice(lvl.price, asset.currency, asset.decimals)}
                            </span>
                            <span className="text-[9px] text-zinc-500 uppercase">
                              {lvl.exchange === 'Coinbase' ? 'CB' : 'KC'}
                            </span>
                          </div>
                          <span className="relative text-zinc-300">{formatCompactUsd(lvl.totalUsd)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-zinc-500 px-1.5 pb-0.5 uppercase">
                        <span>Venda (Ask)</span>
                        <span>Total</span>
                      </div>
                      {asks.map((lvl, idx) => (
                        <div
                          key={`a-${idx}`}
                          className="relative flex items-center justify-between px-1.5 py-1 rounded overflow-hidden"
                        >
                          <div
                            className="absolute inset-y-0 left-0 bg-rose-500/15 transition-all duration-300"
                            style={{ width: `${Math.min(100, (lvl.totalUsd / maxAsk) * 100)}%` }}
                          />
                          <div className="relative flex items-center gap-1.5 min-w-0">
                            <span className="text-rose-400 font-medium">
                              {formatPrice(lvl.price, asset.currency, asset.decimals)}
                            </span>
                            <span className="text-[9px] text-zinc-500 uppercase">
                              {lvl.exchange === 'Coinbase' ? 'CB' : 'KC'}
                            </span>
                          </div>
                          <span className="relative text-zinc-300">{formatCompactUsd(lvl.totalUsd)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
              <p className="text-[11px] text-zinc-500">{asset.sessionHint} · Volatilidade {asset.volatility}</p>
            </div>
          ) : (
            <div className="space-y-2.5 p-4 rounded-xl bg-[#131317] border border-white/[0.07]">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-medium text-zinc-300">
                  Fluxo da sessão ({asset.source})
                </span>
                <span className="font-mono tabular-nums text-zinc-400">
                  {buyPct}% Compra · {100 - buyPct}% Venda
                </span>
              </div>
              <div className="h-2 w-full rounded-full overflow-hidden flex bg-rose-500/40">
                <div className="h-full bg-emerald-500 transition-all duration-300" style={{ width: `${buyPct}%` }} />
              </div>
              <p className="text-[11px] text-zinc-500">
                Livro de ofertas nível 2 é exibido apenas para criptomoedas (Coinbase + KuCoin). Para {asset.assetClass}, o fluxo acompanha o range intradiário real da fonte.
              </p>
            </div>
          )}

          {/* Fundamentals */}
          {asset.fundamentals && (
            <div className="space-y-2 pt-4 border-t border-white/[0.07]">
              <h3 className="text-xs font-medium text-zinc-400">Fundamentos & Contexto</h3>
              <p className="text-sm text-zinc-300 leading-relaxed">{asset.fundamentals.narrative}</p>
              <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-zinc-500 pt-1">
                {asset.fundamentals.sector && <span>Setor: <strong className="text-zinc-300 font-medium">{asset.fundamentals.sector}</strong></span>}
                {asset.fundamentals.marketCap && <span>Valor de mercado: <strong className="text-zinc-300 font-mono font-medium">{asset.fundamentals.marketCap}</strong></span>}
                {asset.fundamentals.peRatio && <span>P/L: <strong className="text-zinc-300 font-mono font-medium">{asset.fundamentals.peRatio}</strong></span>}
                {asset.fundamentals.dividendYield && <span>Dividendos: <strong className="text-zinc-300 font-mono font-medium">{asset.fundamentals.dividendYield}</strong></span>}
              </div>
            </div>
          )}

          {/* On-demand Live AI Analysis */}
          <div className="pt-4 border-t border-white/[0.07] space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">Análise Institucional em Tempo Real</h3>
                <p className="text-xs text-zinc-500">Cruza notícias recentes, macro e fluxo global com fontes verificáveis.</p>
              </div>
              {!analysis ? (
                <button
                  type="button"
                  onClick={runLiveAnalysis}
                  disabled={loadingAnalysis}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {loadingAnalysis && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{loadingAnalysis ? 'Analisando...' : 'Gerar Raio-X'}</span>
                </button>
              ) : (
                <span className="text-[11px] font-mono tabular-nums text-emerald-400 shrink-0">
                  Atualizado {new Date(analysis.generatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>

            {analysisError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3.5 py-2.5">
                {analysisError}
              </p>
            )}

            {analysis && (
              <div className="bg-[#141418] border border-white/[0.09] rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <DirectionLabel dir={analysis.bias} />
                  <span className="font-mono tabular-nums text-yellow-400">
                    Convicção {analysis.convictionPct}% · {analysis.timeframe}
                  </span>
                </div>
                <div className="space-y-2">
                  <h4 className="text-base font-semibold text-zinc-100">{analysis.headline}</h4>
                  <p className="text-sm text-zinc-300 leading-relaxed">{analysis.executiveSummary}</p>
                  <p className="text-xs text-zinc-400 leading-relaxed">{analysis.institutionalThesis}</p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-white/[0.07] font-mono tabular-nums">
                  <div>
                    <p className="text-[10px] text-zinc-500 font-sans">Entrada sugerida</p>
                    <p className="text-xs text-zinc-100 mt-0.5">{formatPrice(analysis.suggestedEntry, asset.currency, asset.decimals)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-zinc-500 font-sans">Stop técnico</p>
                    <p className="text-xs text-rose-400 mt-0.5">{formatPrice(analysis.suggestedStop, asset.currency, asset.decimals)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-zinc-500 font-sans">Alvo 1</p>
                    <p className="text-xs text-emerald-400 mt-0.5">{formatPrice(analysis.suggestedTarget1, asset.currency, asset.decimals)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-zinc-500 font-sans">Alvo 2</p>
                    <p className="text-xs text-emerald-400 mt-0.5">{formatPrice(analysis.suggestedTarget2, asset.currency, asset.decimals)}</p>
                  </div>
                </div>

                {analysis.macroCatalysts.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-white/[0.07]">
                    <p className="text-xs font-medium text-zinc-400">Catalisadores</p>
                    <ul className="space-y-1 text-xs text-zinc-300">
                      {analysis.macroCatalysts.map((c, i) => (
                        <li key={i}>- {c}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {analysis.sources.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-white/[0.07]">
                    <p className="text-xs font-medium text-zinc-400">Fontes consultadas</p>
                    <div className="flex flex-col gap-1">
                      {analysis.sources.slice(0, 4).map((s, i) => (
                        <a
                          key={i}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-yellow-400/90 hover:text-yellow-300 truncate"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{s.title || s.url}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onPublishAsSignal(analysis, asset)}
                  className="w-full py-2 rounded-lg border border-white/12 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  Salvar como Sinal na Aba Sinais Filtrados
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-6 py-4 border-t border-white/[0.08] bg-[#0B0B0D] flex flex-col sm:flex-row gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              onOpenCalculator({
                symbol: asset.symbol,
                direction: defaultDir,
                entryPrice: Number(defaultEntry.toFixed(asset.decimals)),
                stopLoss: Number(defaultStop.toFixed(asset.decimals)),
                targetPrice: Number(defaultTarget.toFixed(asset.decimals)),
              })
            }
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 transition-colors cursor-pointer"
          >
            <Calculator className="w-4 h-4" />
            <span>Calcular Trava de Risco</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onValidateWithConcierge(
                `Ativo ${asset.symbol} (${asset.displayName}), preço atual ${formatPrice(
                  asset.price,
                  asset.currency,
                  asset.decimals
                )}, viés ${defaultDir}, entrada sugerida ${defaultEntry.toFixed(
                  asset.decimals
                )}, stop ${defaultStop.toFixed(asset.decimals)}, alvo ${defaultTarget.toFixed(
                  asset.decimals
                )}.`,
                asset.symbol
              )
            }
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-white/12 text-zinc-200 text-xs font-medium hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <HeadphonesIcon className="w-4 h-4" />
            <span>Validar com Concierge</span>
          </button>
        </div>
      </div>
    </div>
  );
}
