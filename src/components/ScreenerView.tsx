import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  Globe2,
  LayoutGrid,
  List,
  Loader2,
  Minus,
  Search,
  Star,
} from 'lucide-react';
import type { AssetClass, MarketAsset } from '../types';
import {
  CONSENSUS_TIERS,
  type ConsensusTier,
  formatConsensusIndex,
  getAssetPotentialPct,
  getConsensusBreakdown,
  getConsensusIndex,
  getConsensusTier,
  getSma200DistancePct,
  getTierStyles,
} from '../utils/consensus';
import { formatCompactUsd, formatPrice } from '../utils/format';
import { AssetLogo } from './AssetLogo';

type ScreenerViewProps = {
  assets: MarketAsset[];
  favoriteSymbols: string[];
  onToggleFavorite: (symbol: string) => void;
  onSelectAsset: (asset: MarketAsset) => void;
  onAssetLookedUp: (asset: MarketAsset) => void;
};

type SortKey = 'consensusIndex' | 'potentialPct' | 'change24hPct' | 'price' | 'symbol';

const CLASSES: Array<{ id: 'Todos' | 'Favoritos' | AssetClass; label: string }> = [
  { id: 'Todos', label: 'Todos' },
  { id: 'Favoritos', label: 'Favoritos' },
  { id: 'Criptomoedas', label: 'Cripto' },
  { id: 'Forex & Moedas', label: 'Forex' },
  { id: 'Ouro & Commodities', label: 'Commodities' },
  { id: 'Ações EUA', label: 'Ações EUA' },
  { id: 'Índices Globais', label: 'Índices' },
  { id: 'ETFs', label: 'ETFs' },
];

const SUGGESTED_TICKERS = ['PLTR', 'TSM', 'COIN', 'ASML', 'MSTR', 'XPT/USD', 'EUR/JPY', 'PEPE'];

function MiniSparkline({ points, positive }: { points: number[]; positive: boolean }) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const w = 68;
  const h = 22;
  const d = points
    .map((p, idx) => {
      const x = (idx / (points.length - 1)) * w;
      const y = h - ((p - min) / span) * (h - 4) - 2;
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="inline-block overflow-visible">
      <path
        d={d}
        fill="none"
        stroke={positive ? '#22C55E' : '#EF4444'}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ConsensusBars({ asset }: { asset: MarketAsset }) {
  const { buyCount, holdCount, sellCount, buyPct, holdPct, sellPct } = getConsensusBreakdown(asset);
  return (
    <div className="space-y-1.5 font-mono tabular-nums text-[10px]">
      <div className="grid grid-cols-[46px_1fr_54px] items-center gap-2">
        <span className="text-emerald-400 font-semibold tracking-wide">COMPRA</span>
        <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
          <div className="h-full rounded-full bg-emerald-400 transition-all duration-300" style={{ width: `${buyPct}%` }} />
        </div>
        <span className="text-right text-zinc-300">
          {buyCount} ({buyPct}%)
        </span>
      </div>
      <div className="grid grid-cols-[46px_1fr_54px] items-center gap-2">
        <span className="text-amber-400 font-semibold tracking-wide">MANTER</span>
        <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
          <div className="h-full rounded-full bg-amber-400 transition-all duration-300" style={{ width: `${holdPct}%` }} />
        </div>
        <span className="text-right text-zinc-400">
          {holdCount} ({holdPct}%)
        </span>
      </div>
      <div className="grid grid-cols-[46px_1fr_54px] items-center gap-2">
        <span className="text-rose-400 font-semibold tracking-wide">VENDA</span>
        <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
          <div className="h-full rounded-full bg-rose-400 transition-all duration-300" style={{ width: `${sellPct}%` }} />
        </div>
        <span className="text-right text-zinc-400">
          {sellCount} ({sellPct}%)
        </span>
      </div>
    </div>
  );
}

export function ScreenerView({
  assets,
  favoriteSymbols,
  onToggleFavorite,
  onSelectAsset,
  onAssetLookedUp,
}: ScreenerViewProps) {
  const [selectedClass, setSelectedClass] = useState<'Todos' | 'Favoritos' | AssetClass>('Todos');
  const [selectedTier, setSelectedTier] = useState<'Todos' | ConsensusTier>('Todos');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('consensusIndex');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  // On-demand international lookup state
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState('');

  const handleOnDemandLookup = async (queryOverride?: string) => {
    const q = (queryOverride ?? search).trim();
    if (!q || lookingUp) return;
    setLookingUp(true);
    setLookupError('');
    try {
      const res = await fetch('/api/market/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Não foi possível localizar esse ativo internacional.');
      }
      const found = data.asset as MarketAsset;
      onAssetLookedUp(found);
      onSelectAsset(found);
      setSearch('');
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Erro ao consultar ativo.');
    } finally {
      setLookingUp(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets
      .filter((a) => {
        if (selectedClass === 'Favoritos' && !favoriteSymbols.includes(a.symbol)) return false;
        if (selectedClass !== 'Todos' && selectedClass !== 'Favoritos' && a.assetClass !== selectedClass)
          return false;
        const idx = getConsensusIndex(a.consensusScore);
        const tier = getConsensusTier(idx);
        if (selectedTier !== 'Todos' && tier !== selectedTier) return false;
        if (
          q &&
          !a.symbol.toLowerCase().includes(q) &&
          !a.displayName.toLowerCase().includes(q) &&
          !(a.sectorLabel || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortKey === 'symbol') return a.symbol.localeCompare(b.symbol);
        if (sortKey === 'consensusIndex') return b.consensusScore - a.consensusScore;
        if (sortKey === 'potentialPct') {
          const pb = getAssetPotentialPct(b) ?? -999;
          const pa = getAssetPotentialPct(a) ?? -999;
          return pb - pa;
        }
        return b[sortKey] - a[sortKey];
      });
  }, [assets, selectedClass, selectedTier, favoriteSymbols, search, sortKey]);

  // Featured "Destaque do Consenso" (always highest conviction from current filtered list or global catalog)
  const featuredAsset = useMemo(() => {
    const pool = filtered.length > 0 ? filtered : assets;
    return [...pool].sort((a, b) => b.consensusScore - a.consensusScore)[0] ?? null;
  }, [filtered, assets]);

  const cardsList = useMemo(() => {
    if (!featuredAsset) return filtered;
    return filtered.filter((a) => a.symbol !== featuredAsset.symbol || filtered.length === 1);
  }, [filtered, featuredAsset]);

  const featuredIdx = featuredAsset ? getConsensusIndex(featuredAsset.consensusScore) : 0;
  const featuredTier = getConsensusTier(featuredIdx);
  const featuredStyles = getTierStyles(featuredTier);
  const featuredPotential = featuredAsset ? getAssetPotentialPct(featuredAsset) : null;
  const featuredSmaDist = featuredAsset ? getSma200DistancePct(featuredAsset) : null;
  const featuredBreakdown = featuredAsset ? getConsensusBreakdown(featuredAsset) : null;

  return (
    <div className="space-y-6">
      {/* Top Asset Class Tabs + On-Demand International Search */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Asset Classes */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {CLASSES.map((c) => {
              const active = selectedClass === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedClass(c.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    active
                      ? 'bg-yellow-400 text-[#0A0A0B] border-yellow-400'
                      : 'bg-[#111114] border-white/[0.08] text-zinc-400 hover:text-zinc-100 hover:border-white/20'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          {/* Search + On-Demand Lookup */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (search.trim()) handleOnDemandLookup();
            }}
            className="flex items-center gap-2 w-full xl:w-auto xl:min-w-[390px]"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (lookupError) setLookupError('');
                }}
                placeholder="Buscar ticker global (NVDA, TSM, PEPE, EUR/JPY)..."
                className="w-full pl-10 pr-4 py-2 rounded-lg bg-[#111114] border border-white/[0.1] text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-yellow-400"
              />
            </div>
            <button
              type="submit"
              disabled={!search.trim() || lookingUp}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/[0.08] border border-white/12 text-xs font-semibold text-zinc-100 hover:bg-yellow-400 hover:text-[#0A0A0B] hover:border-yellow-400 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lookingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe2 className="w-3.5 h-3.5" />}
              <span>Buscar ao vivo</span>
            </button>
          </form>
        </div>

        {lookupError && (
          <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-4 py-2.5">
            {lookupError}
          </p>
        )}

        {/* Quick Global Lookup Chips */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
          <span>Consulta rápida internacional:</span>
          {SUGGESTED_TICKERS.map((tk) => (
            <button
              key={tk}
              type="button"
              disabled={lookingUp}
              onClick={() => handleOnDemandLookup(tk)}
              className="px-2 py-0.5 rounded bg-[#141418] border border-white/[0.07] font-mono text-zinc-300 hover:border-yellow-400/50 hover:text-yellow-300 transition-colors cursor-pointer disabled:opacity-50"
            >
              +{tk}
            </button>
          ))}
        </div>
      </div>

      {/* Main Showcase: Featured Spotlight + Consensus Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: DESTAQUE DO CONSENSO */}
        {featuredAsset && (
          <section className="xl:col-span-4 2xl:col-span-3 space-y-3 xl:sticky xl:top-20">
            <h2 className="text-base font-semibold text-zinc-100 tracking-tight">
              Destaque do Consenso
            </h2>
            <div
              className={`bg-[#0E0E11] border rounded-2xl p-6 space-y-5 transition-all ${featuredStyles.cardGlow}`}
            >
              <div className="flex items-start justify-between gap-3">
                <AssetLogo asset={featuredAsset} size="xl" />
                <div className="text-right font-mono tabular-nums">
                  {featuredPotential !== null ? (
                    <>
                      <p className="text-[10px] text-zinc-500 tracking-wider">ALVO WALL ST.</p>
                      <p
                        className={`text-lg font-bold ${
                          featuredPotential >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {featuredPotential >= 0 ? '+' : ''}
                        {featuredPotential.toLocaleString('pt-BR', {
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        })}
                        %
                      </p>
                    </>
                  ) : featuredAsset.technicals?.rsi != null ? (
                    <>
                      <p className="text-[10px] text-zinc-500 tracking-wider">RSI (14)</p>
                      <p className="text-lg font-bold text-zinc-100">
                        {featuredAsset.technicals.rsi.toFixed(1)}
                      </p>
                    </>
                  ) : featuredSmaDist !== null ? (
                    <>
                      <p className="text-[10px] text-zinc-500 tracking-wider">VS SMA200</p>
                      <p className={`text-lg font-bold ${featuredSmaDist >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {featuredSmaDist >= 0 ? '+' : ''}{featuredSmaDist.toFixed(1)}%
                      </p>
                    </>
                  ) : null}
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {formatPrice(featuredAsset.price, featuredAsset.currency, featuredAsset.decimals)}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="text-lg font-bold text-zinc-100 uppercase tracking-tight leading-snug">
                  {featuredAsset.displayName}
                </h3>
                <p className="text-xs text-zinc-400 mt-1">
                  <span className="font-mono font-semibold text-zinc-200">{featuredAsset.symbol}</span>
                  {' · '}
                  {featuredAsset.sectorLabel || featuredAsset.assetClass}
                </p>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                <p className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                  {featuredBreakdown?.kind === 'analistas'
                    ? 'Consenso Wall Street'
                    : 'Consenso Técnico ao Vivo'}
                </p>
                <ConsensusBars asset={featuredAsset} />
                <p className="text-[11px] text-zinc-500 font-mono pt-1 uppercase">
                  {featuredBreakdown ? featuredBreakdown.unitLabel : 'Dados ao vivo'}
                  {featuredAsset.technicals?.adx != null ? ` · ADX ${featuredAsset.technicals.adx.toFixed(0)}` : ''}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                <span className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                  Índice de Consenso
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono text-xs font-bold tabular-nums ${featuredStyles.badgeBg} ${featuredStyles.badgeText} ${featuredStyles.badgeBorder}`}
                >
                  <span>{formatConsensusIndex(featuredIdx)}</span>
                  <span className="font-sans text-[10px] tracking-wide uppercase">
                    {featuredTier}
                  </span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => onSelectAsset(featuredAsset)}
                className="w-full py-2.5 rounded-xl bg-yellow-400 text-[#0A0A0B] text-xs font-bold hover:bg-yellow-300 transition-colors cursor-pointer"
              >
                Ver Consenso Detalhado
              </button>
            </div>
          </section>
        )}

        {/* RIGHT: RASTREADOR DE OPORTUNIDADES */}
        <section className={`${featuredAsset ? 'xl:col-span-8 2xl:col-span-9' : 'xl:col-span-12'} space-y-4`}>
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-zinc-100 tracking-tight">
                Rastreador de Oportunidades Globais
              </h2>
              <span className="text-xs font-mono tabular-nums text-zinc-500">
                <strong className="text-zinc-200">{filtered.length}</strong> de{' '}
                <strong className="text-zinc-200">{assets.length}</strong> ativos
              </span>
            </div>

            {/* Rating Tier Filter Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {CONSENSUS_TIERS.map((tier) => {
                const active = selectedTier === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setSelectedTier(tier)}
                    className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                      active
                        ? 'bg-white/[0.12] border-yellow-400/70 text-yellow-300'
                        : 'bg-[#111114] border-white/[0.08] text-zinc-400 hover:text-zinc-100 hover:border-white/20'
                    }`}
                  >
                    {tier}
                  </button>
                );
              })}
            </div>

            {/* Sort & View Toggle Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span>Ordenar:</span>
                <select
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value as SortKey)}
                  aria-label="Ordenar ativos"
                  className="px-3 py-1.5 rounded-lg bg-[#111114] border border-white/[0.1] text-xs text-zinc-100 focus:outline-none focus:border-yellow-400 cursor-pointer"
                >
                  <option value="consensusIndex">Índice de Consenso</option>
                  <option value="potentialPct">Maior Potencial</option>
                  <option value="change24hPct">Variação 24h</option>
                  <option value="price">Maior Preço</option>
                  <option value="symbol">Ordem Alfabética</option>
                </select>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111114] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                    viewMode === 'cards' ? 'bg-yellow-400 text-[#0A0A0B]' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Vitrine</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                    viewMode === 'table' ? 'bg-yellow-400 text-[#0A0A0B]' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>Tabela</span>
                </button>
              </div>
            </div>
          </div>

          {/* EMPTY / ON-DEMAND LOOKUP CTA */}
          {filtered.length === 0 && (
            <div className="bg-[#111114] border border-white/[0.08] rounded-2xl p-10 text-center space-y-4">
              <p className="text-sm text-zinc-300">
                {search.trim()
                  ? `Nenhum ativo da vitrine corresponde a "${search.trim()}".`
                  : 'Nenhum ativo encontrado com os filtros selecionados.'}
              </p>
              {search.trim() && (
                <button
                  type="button"
                  disabled={lookingUp}
                  onClick={() => handleOnDemandLookup()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-yellow-400 text-[#0A0A0B] text-xs font-bold hover:bg-yellow-300 cursor-pointer disabled:opacity-50"
                >
                  {lookingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe2 className="w-4 h-4" />}
                  <span>Buscar e analisar "{search.trim().toUpperCase()}" ao vivo</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSelectedClass('Todos');
                  setSelectedTier('Todos');
                }}
                className="block mx-auto text-xs text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                Limpar filtros
              </button>
            </div>
          )}

          {/* VITRINE CARDS VIEW */}
          {filtered.length > 0 && viewMode === 'cards' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-4">
              {cardsList.map((asset) => {
                const fav = favoriteSymbols.includes(asset.symbol);
                const idx = getConsensusIndex(asset.consensusScore);
                const tier = getConsensusTier(idx);
                const st = getTierStyles(tier);
                const pot = getAssetPotentialPct(asset);
                const br = getConsensusBreakdown(asset);
                const pos24 = asset.change24hPct >= 0;

                return (
                  <article
                    key={asset.symbol}
                    onClick={() => onSelectAsset(asset)}
                    className="bg-[#111114] border border-white/[0.08] hover:border-yellow-400/45 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all hover:bg-[#141419] cursor-pointer group"
                  >
                    <div className="space-y-4">
                      {/* Header: Logo + Potential */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <AssetLogo asset={asset} size="md" />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFavorite(asset.symbol);
                            }}
                            aria-label={fav ? 'Remover dos favoritos' : 'Favoritar'}
                            className="p-1 text-zinc-600 hover:text-yellow-400 cursor-pointer"
                          >
                            <Star className={`w-3.5 h-3.5 ${fav ? 'fill-yellow-400 text-yellow-400' : ''}`} />
                          </button>
                        </div>

                        <div className="text-right font-mono tabular-nums shrink-0">
                          {pot !== null ? (
                            <>
                              <p className="text-[10px] text-zinc-500 tracking-wider">ALVO WALL ST.</p>
                              <p className={`text-sm font-bold ${pot >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                {pot >= 0 ? '+' : ''}
                                {pot.toLocaleString('pt-BR', {
                                  minimumFractionDigits: 1,
                                  maximumFractionDigits: 1,
                                })}
                                %
                              </p>
                            </>
                          ) : asset.technicals?.rsi != null ? (
                            <>
                              <p className="text-[10px] text-zinc-500 tracking-wider">RSI (14)</p>
                              <p className="text-sm font-bold text-zinc-200">
                                {asset.technicals.rsi.toFixed(1)}
                              </p>
                            </>
                          ) : (
                            <p className="text-[10px] text-zinc-500 tracking-wider">—</p>
                          )}
                        </div>
                      </div>

                      {/* Identity + Live Price */}
                      <div>
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="text-sm font-bold text-zinc-100 group-hover:text-yellow-300 transition-colors uppercase truncate">
                            {asset.displayName}
                          </h3>
                          <span className="font-mono text-xs tabular-nums text-zinc-200 shrink-0">
                            {formatPrice(asset.price, asset.currency, asset.decimals)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p className="text-[11px] text-zinc-500 truncate">
                            <span className="font-mono text-zinc-400">{asset.symbol}</span>
                            {' · '}
                            {asset.sectorLabel || asset.assetClass}
                          </p>
                          <span
                            className={`font-mono text-[11px] tabular-nums shrink-0 ${
                              pos24 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {pos24 ? '+' : ''}
                            {asset.change24hPct.toFixed(2)}%
                          </span>
                        </div>
                      </div>

                      {/* Rating Label */}
                      <p className={`text-[11px] font-bold tracking-wider uppercase ${st.text}`}>
                        {tier}
                        {asset.isCustomLookup ? ' · SOB DEMANDA' : ''}
                      </p>

                      {/* Consensus Bars */}
                      <div className="space-y-2">
                        <p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
                          {br.kind === 'analistas' ? 'Consenso Wall Street' : 'Consenso Técnico'}
                        </p>
                        <ConsensusBars asset={asset} />
                      </div>
                    </div>

                    {/* Footer: Real Source Count + Index Badge */}
                    <div className="space-y-3 pt-3 border-t border-white/[0.06]">
                      <p className="text-[10px] font-mono text-zinc-500 uppercase">
                        {br.unitLabel}
                      </p>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2.5 py-1 rounded-md border font-mono text-[11px] font-bold tabular-nums ${st.badgeBg} ${st.badgeText} ${st.badgeBorder}`}
                        >
                          ÍNDICE {formatConsensusIndex(idx)}
                        </span>
                        <span className="text-xs font-medium text-zinc-300 group-hover:text-yellow-300 transition-colors">
                          Ver Consenso →
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* TABLE VIEW */}
          {filtered.length > 0 && viewMode === 'table' && (
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.07] text-[11px] font-medium text-zinc-500">
                      <th className="py-3 pl-4 pr-2 w-9"></th>
                      <th className="py-3 px-3">Ativo</th>
                      <th className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSortKey('price')}
                          className="inline-flex items-center gap-1 hover:text-zinc-200 cursor-pointer"
                        >
                          Preço <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSortKey('change24hPct')}
                          className="inline-flex items-center gap-1 hover:text-zinc-200 cursor-pointer"
                        >
                          24h <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="py-3 px-3 text-right hidden md:table-cell">Alvo / RSI</th>
                      <th className="py-3 px-3 text-center hidden lg:table-cell">Tendência</th>
                      <th className="py-3 px-3 text-right hidden sm:table-cell">Volume 24h</th>
                      <th className="py-3 px-3">Viés</th>
                      <th className="py-3 pl-3 pr-5 text-right">
                        <button
                          type="button"
                          onClick={() => setSortKey('consensusIndex')}
                          className="inline-flex items-center gap-1 hover:text-zinc-200 cursor-pointer"
                        >
                          Índice <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-xs">
                    {filtered.map((asset) => {
                      const fav = favoriteSymbols.includes(asset.symbol);
                      const pos = asset.change24hPct >= 0;
                      const idx = getConsensusIndex(asset.consensusScore);
                      const tier = getConsensusTier(idx);
                      const st = getTierStyles(tier);
                      const pot = getAssetPotentialPct(asset);

                      return (
                        <tr
                          key={asset.symbol}
                          className="h-14 hover:bg-white/[0.03] transition-colors cursor-pointer"
                          onClick={() => onSelectAsset(asset)}
                        >
                          <td className="pl-4 pr-2 py-2" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => onToggleFavorite(asset.symbol)}
                              aria-label={fav ? 'Remover favorito' : 'Favoritar'}
                              className="p-1 text-zinc-600 hover:text-yellow-400 cursor-pointer"
                            >
                              <Star className={`w-3.5 h-3.5 ${fav ? 'fill-yellow-400 text-yellow-400' : ''}`} />
                            </button>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              <AssetLogo asset={asset} size="sm" />
                              <div>
                                <p className="font-semibold text-zinc-100">{asset.symbol}</p>
                                <p className="text-[11px] text-zinc-500">{asset.displayName}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-100 whitespace-nowrap">
                            {formatPrice(asset.price, asset.currency, asset.decimals)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                              pos ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {pos ? '+' : ''}
                            {asset.change24hPct.toFixed(2)}%
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums hidden md:table-cell whitespace-nowrap ${
                              pot !== null
                                ? pot >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                                : 'text-zinc-300'
                            }`}
                          >
                            {pot !== null
                              ? `${pot >= 0 ? '+' : ''}${pot.toFixed(1)}%`
                              : asset.technicals?.rsi != null
                              ? `RSI ${asset.technicals.rsi.toFixed(0)}`
                              : '—'}
                          </td>
                          <td className="px-3 py-2 text-center hidden lg:table-cell">
                            <MiniSparkline points={asset.sparkline} positive={pos} />
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-400 hidden sm:table-cell whitespace-nowrap">
                            {formatCompactUsd(asset.volume24hUsd)}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {asset.consensusBias === 'COMPRA' ? (
                              <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                                <ArrowUpRight className="w-3.5 h-3.5" /> Compra
                              </span>
                            ) : asset.consensusBias === 'VENDA' ? (
                              <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
                                <ArrowDownRight className="w-3.5 h-3.5" /> Venda
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
                                <Minus className="w-3.5 h-3.5" /> Neutro
                              </span>
                            )}
                          </td>
                          <td className="pl-3 pr-5 py-2 text-right whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border font-mono text-[11px] font-bold tabular-nums ${st.badgeBg} ${st.badgeText} ${st.badgeBorder}`}
                            >
                              {formatConsensusIndex(idx)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
