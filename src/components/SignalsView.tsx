import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  Calculator,
  ExternalLink,
  HeadphonesIcon,
  Minus,
  Search,
  Star,
} from 'lucide-react';
import type { MarketAsset, TradeSignal } from '../types';
import { formatPrice, formatRelativeTime } from '../utils/format';
import { AssetLogo } from './AssetLogo';

type SignalsViewProps = {
  signals: TradeSignal[];
  assets: MarketAsset[];
  favoriteSymbols: string[];
  onToggleFavorite: (symbol: string) => void;
  onOpenCalculator: (signal: TradeSignal) => void;
  onValidateWithConcierge: (signal: TradeSignal) => void;
  onLogToJournal: (signal: TradeSignal) => void;
  onSelectAsset: (asset: MarketAsset) => void;
};

export function SignalsView({
  signals,
  assets,
  favoriteSymbols,
  onToggleFavorite,
  onOpenCalculator,
  onValidateWithConcierge,
  onLogToJournal,
  onSelectAsset,
}: SignalsViewProps) {
  const [filterDir, setFilterDir] = useState<'TODOS' | 'COMPRA' | 'VENDA' | 'FAVORITOS'>('TODOS');
  const [filterStatus, setFilterStatus] = useState<'TODOS' | 'ATIVO' | 'AGUARDANDO' | 'ENCERRADOS'>('TODOS');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return signals.filter((s) => {
      if (filterDir === 'FAVORITOS' && !favoriteSymbols.includes(s.symbol)) return false;
      if ((filterDir === 'COMPRA' || filterDir === 'VENDA') && s.direction !== filterDir) return false;
      if (filterStatus === 'ATIVO' && s.status !== 'ATIVO') return false;
      if (filterStatus === 'AGUARDANDO' && s.status !== 'AGUARDANDO') return false;
      if (
        filterStatus === 'ENCERRADOS' &&
        s.status !== 'ALVO_ATINGIDO' &&
        s.status !== 'STOP_ACIONADO'
      )
        return false;
      if (
        q &&
        !s.symbol.toLowerCase().includes(q) &&
        !s.displayName.toLowerCase().includes(q) &&
        !s.assetClass.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [signals, filterDir, filterStatus, search, favoriteSymbols]);

  const statusLabel = (st: TradeSignal['status']) => {
    switch (st) {
      case 'ATIVO':
        return { text: 'Ativo', cls: 'text-emerald-400' };
      case 'AGUARDANDO':
        return { text: 'Aguardando entrada', cls: 'text-amber-400' };
      case 'ALVO_ATINGIDO':
        return { text: 'Alvo atingido', cls: 'text-yellow-400' };
      case 'STOP_ACIONADO':
        return { text: 'Stop acionado', cls: 'text-rose-400' };
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111114] border border-white/[0.07]">
            {(['TODOS', 'COMPRA', 'VENDA', 'FAVORITOS'] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setFilterDir(item)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  filterDir === item
                    ? 'bg-yellow-400 text-[#0A0A0B]'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {item === 'TODOS'
                  ? 'Todos'
                  : item === 'COMPRA'
                  ? 'Compra'
                  : item === 'VENDA'
                  ? 'Venda'
                  : 'Favoritos'}
              </button>
            ))}
          </div>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}
            aria-label="Filtrar por status"
            className="px-3 py-2 rounded-lg bg-[#111114] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none focus:border-yellow-400"
          >
            <option value="TODOS">Todos os status</option>
            <option value="ATIVO">Ativos</option>
            <option value="AGUARDANDO">Aguardando entrada</option>
            <option value="ENCERRADOS">Encerrados</option>
          </select>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por ativo ou classe..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#111114] border border-white/[0.08] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-yellow-400"
          />
        </div>
      </div>

      {/* Signal cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {filtered.map((sig) => {
          const assetMatch = assets.find((a) => a.symbol === sig.symbol);
          const dec = assetMatch?.decimals ?? (sig.entryPrice < 10 ? 4 : 2);
          const cur = assetMatch?.currency ?? 'USD';
          const fav = favoriteSymbols.includes(sig.symbol);
          const st = statusLabel(sig.status);
          const totalSources = Math.max(1, sig.sourcesBuy + sig.sourcesNeutral + sig.sourcesSell);

          return (
            <article
              key={sig.id}
              className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-4">
                {/* Quiet metadata line */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500">
                    <span className={st.cls}>{st.text}</span>
                    <span>·</span>
                    <span>{sig.timeframe}</span>
                    <span>·</span>
                    <span>{sig.origin === 'IA' ? 'Análise IA verificada' : sig.author}</span>
                    <span>·</span>
                    <span>{formatRelativeTime(sig.createdAt)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(sig.symbol)}
                    aria-label={fav ? 'Remover favorito' : 'Favoritar sinal'}
                    className="p-1 text-zinc-500 hover:text-yellow-400 cursor-pointer shrink-0"
                  >
                    <Star className={`w-4 h-4 ${fav ? 'fill-yellow-400 text-yellow-400' : ''}`} />
                  </button>
                </div>

                {/* Title + Direction */}
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    {assetMatch && <AssetLogo asset={assetMatch} size="md" />}
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => assetMatch && onSelectAsset(assetMatch)}
                        className="text-left group cursor-pointer"
                      >
                        <h3 className="text-lg font-semibold text-zinc-100 group-hover:text-yellow-300 transition-colors">
                          {sig.symbol}{' '}
                          <span className="text-sm font-normal text-zinc-400">· {sig.displayName}</span>
                        </h3>
                      </button>
                      {assetMatch && (
                        <p className="text-xs font-mono tabular-nums text-zinc-500 mt-0.5">
                          Preço atual: {formatPrice(assetMatch.price, cur, dec)} (
                          <span className={assetMatch.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                            {assetMatch.change24hPct >= 0 ? '+' : ''}
                            {assetMatch.change24hPct.toFixed(2)}%
                          </span>
                          )
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {sig.direction === 'COMPRA' ? (
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-400">
                        <ArrowUpRight className="w-4 h-4" />
                        Compra
                      </span>
                    ) : sig.direction === 'VENDA' ? (
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-rose-400">
                        <ArrowDownRight className="w-4 h-4" />
                        Venda
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-amber-400">
                        <Minus className="w-4 h-4" />
                        Neutro
                      </span>
                    )}
                    <p className="text-xs font-mono tabular-nums text-yellow-400 mt-0.5">
                      R:R 1:{sig.riskReward.toFixed(2)}
                    </p>
                  </div>
                </div>

                {/* Entry / Stop / TP grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3.5 border-y border-white/[0.06] font-mono tabular-nums">
                  <div>
                    <p className="text-[11px] font-sans text-zinc-500">Entrada</p>
                    <p className="text-sm font-medium text-zinc-100 mt-0.5">
                      {formatPrice(sig.entryPrice, cur, dec)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans text-zinc-500">Stop Loss</p>
                    <p className="text-sm font-medium text-rose-400 mt-0.5">
                      {formatPrice(sig.stopLoss, cur, dec)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans text-zinc-500">Alvo 1</p>
                    <p className="text-sm font-medium text-emerald-400 mt-0.5">
                      {formatPrice(sig.tp1, cur, dec)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans text-zinc-500">Alvo 2</p>
                    <p className="text-sm font-medium text-emerald-400 mt-0.5">
                      {formatPrice(sig.tp2, cur, dec)}
                    </p>
                  </div>
                </div>

                {/* Consensus bar */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">
                      Convergência institucional: <strong className="font-mono text-yellow-400">{sig.consensusPct}%</strong>
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-zinc-500">
                      {sig.sourcesBuy}C · {sig.sourcesNeutral}N · {sig.sourcesSell}V
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-white/[0.06]">
                    <div
                      className="bg-emerald-500 h-full"
                      style={{ width: `${(sig.sourcesBuy / totalSources) * 100}%` }}
                    />
                    <div
                      className="bg-zinc-600 h-full"
                      style={{ width: `${(sig.sourcesNeutral / totalSources) * 100}%` }}
                    />
                    <div
                      className="bg-rose-500 h-full"
                      style={{ width: `${(sig.sourcesSell / totalSources) * 100}%` }}
                    />
                  </div>
                </div>

                {/* Thesis */}
                <p className="text-xs text-zinc-300 leading-relaxed">{sig.thesis}</p>

                {sig.catalysts.length > 0 && (
                  <ul className="space-y-1 text-xs text-zinc-400">
                    {sig.catalysts.slice(0, 3).map((cat, i) => (
                      <li key={i}>- {cat}</li>
                    ))}
                  </ul>
                )}

                {sig.sources && sig.sources.length > 0 && (
                  <div className="flex flex-wrap gap-3 pt-1">
                    {sig.sources.slice(0, 2).map((src, i) => (
                      <a
                        key={i}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-yellow-400/90 hover:text-yellow-300"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span className="truncate max-w-[180px]">{src.title || 'Fonte verificada'}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => onOpenCalculator(sig)}
                  className="flex-1 min-w-[120px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 transition-colors cursor-pointer"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>Calcular Lote</span>
                </button>
                <button
                  type="button"
                  onClick={() => onValidateWithConcierge(sig)}
                  className="flex-1 min-w-[120px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/12 text-zinc-200 text-xs font-medium hover:bg-white/[0.05] transition-colors cursor-pointer"
                >
                  <HeadphonesIcon className="w-3.5 h-3.5" />
                  <span>Validar c/ Concierge</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLogToJournal(sig)}
                  title="Registrar no Meu Diário"
                  className="p-2 rounded-lg border border-white/12 text-zinc-400 hover:text-yellow-300 hover:border-yellow-400/40 transition-colors cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="bg-[#111114] border border-white/[0.07] rounded-xl py-14 px-6 text-center space-y-2">
          <p className="text-sm font-medium text-zinc-200">Nenhum sinal corresponde aos filtros selecionados.</p>
          <p className="text-xs text-zinc-500">
            Ajuste os filtros ou abra qualquer ativo no Rastreador para gerar uma análise institucional ao vivo.
          </p>
        </div>
      )}
    </div>
  );
}
