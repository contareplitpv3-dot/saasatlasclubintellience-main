import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Globe2, Loader2, Search, X } from 'lucide-react';
import type { AppView, MarketAsset, TradeSignal } from '../types';
import { formatPrice } from '../utils/format';
import { AssetLogo } from './AssetLogo';

type CommandPaletteProps = {
  open: boolean;
  onClose: () => void;
  assets: MarketAsset[];
  signals: TradeSignal[];
  onSelectAsset: (asset: MarketAsset) => void;
  onAssetLookedUp: (asset: MarketAsset) => void;
  onNavigate: (view: AppView) => void;
};

const PAGES: Array<{ id: AppView; label: string; desc: string }> = [
  { id: 'dashboard', label: 'Raio-X Global', desc: 'Visão geral do mercado e sinais do dia' },
  { id: 'signals', label: 'Sinais Filtrados', desc: 'Consenso institucional com entrada, alvo e stop' },
  { id: 'screener', label: 'Rastreador de Oportunidades', desc: '45+ ativos globais com logos e busca ao vivo' },
  { id: 'reports', label: 'Relatórios Diários', desc: 'Briefings de liquidez com notícias reais' },
  { id: 'risk', label: 'Calculadora de Trava de Risco', desc: 'Calcule lote e risco por operação' },
  { id: 'journal', label: 'Meu Diário de Operações', desc: 'Histórico, curva de capital e exportação CSV' },
  { id: 'concierge', label: 'Concierge & Suporte', desc: 'Luna (Analista IA 24/7), chamados, corretoras e FAQ' },
  { id: 'settings', label: 'Configurações & Assinatura', desc: 'Banca padrão, teste de 7 dias e gestão' },
  { id: 'admin', label: 'Painel da Mesa', desc: 'Publicar sinais e responder clientes' },
];

export function CommandPalette({
  open,
  onClose,
  assets,
  signals,
  onSelectAsset,
  onAssetLookedUp,
  onNavigate,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState('');

  useEffect(() => {
    if (!open) {
      setQuery('');
      setLookupError('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filteredPages = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PAGES;
    return PAGES.filter(
      (p) => p.label.toLowerCase().includes(q) || p.desc.toLowerCase().includes(q)
    );
  }, [query]);

  const filteredAssets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return assets.slice(0, 6);
    return assets
      .filter(
        (a) =>
          a.symbol.toLowerCase().includes(q) ||
          a.displayName.toLowerCase().includes(q) ||
          a.assetClass.toLowerCase().includes(q) ||
          (a.sectorLabel || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [assets, query]);

  const handleLookupExternal = async () => {
    const q = query.trim();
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
      if (!res.ok) throw new Error(data?.error || 'Ativo não encontrado.');
      const found = data.asset as MarketAsset;
      onAssetLookedUp(found);
      onSelectAsset(found);
      onClose();
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Erro ao buscar ativo.');
    } finally {
      setLookingUp(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-xl bg-[#121216] border border-white/12 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08]">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (lookupError) setLookupError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && query.trim() && filteredAssets.length === 0) {
                e.preventDefault();
                handleLookupExternal();
              }
            }}
            placeholder="Buscar ativo global (BTC, TSM, PLTR, EUR/JPY) ou módulo..."
            className="flex-1 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar busca"
            className="p-1 text-zinc-500 hover:text-zinc-200 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
          {query.trim().length >= 2 && (
            <button
              type="button"
              disabled={lookingUp}
              onClick={handleLookupExternal}
              className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-yellow-400/12 border border-yellow-400/35 text-xs font-medium text-yellow-200 hover:bg-yellow-400/20 transition-colors cursor-pointer disabled:opacity-60"
            >
              <span className="flex items-center gap-2 min-w-0 truncate">
                {lookingUp ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Globe2 className="w-4 h-4 shrink-0" />}
                <span className="truncate">
                  Buscar "{query.trim().toUpperCase()}" ao vivo no mercado internacional
                </span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}

          {lookupError && (
            <p className="px-3 py-2 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg">
              {lookupError}
            </p>
          )}

          {filteredAssets.length > 0 && (
            <div>
              <p className="px-2 pb-1.5 text-xs font-medium text-zinc-500">
                Ativos monitorados ({assets.length} globais · {signals.length} sinais)
              </p>
              <div className="space-y-0.5">
                {filteredAssets.map((asset) => (
                  <button
                    key={asset.symbol}
                    type="button"
                    onClick={() => {
                      onSelectAsset(asset);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg hover:bg-white/[0.05] text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AssetLogo asset={asset} size="sm" />
                      <div className="min-w-0">
                        <span className="text-sm font-semibold text-zinc-100">{asset.symbol}</span>
                        <span className="ml-2 text-xs text-zinc-500 truncate">
                          {asset.displayName} · {asset.assetClass}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono text-xs tabular-nums">
                      <span className="text-zinc-200">
                        {formatPrice(asset.price, asset.currency, asset.decimals)}
                      </span>
                      <span className={`ml-2 ${asset.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {asset.change24hPct >= 0 ? '+' : ''}
                        {asset.change24hPct.toFixed(2)}%
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredPages.length > 0 && (
            <div>
              <p className="px-2 pb-1.5 text-xs font-medium text-zinc-500">Módulos da plataforma</p>
              <div className="space-y-0.5">
                {filteredPages.map((page) => (
                  <button
                    key={page.id}
                    type="button"
                    onClick={() => {
                      onNavigate(page.id);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg hover:bg-white/[0.05] text-left transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-medium text-zinc-100">{page.label}</p>
                      <p className="text-xs text-zinc-500">{page.desc}</p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-zinc-600 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
