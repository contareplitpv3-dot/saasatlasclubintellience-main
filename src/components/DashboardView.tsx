import { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  ExternalLink,
  Minus,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AppView,
  DailyReport,
  FearGreedIndex,
  JournalTrade,
  MarketAsset,
  MarketNewsItem,
  TradeSignal,
  UserProfile,
  WorkspaceSettings,
} from '../types';
import { formatMoney, formatPrice, formatRelativeTime } from '../utils/format';
import lunaAvatar from '../assets/images/luna_analyst_avatar_1798473078844.jpg';
import { AssetLogo } from './AssetLogo';

type DashboardViewProps = {
  profile: UserProfile;
  assets: MarketAsset[];
  signals: TradeSignal[];
  latestReport: DailyReport | undefined;
  journal: JournalTrade[];
  settings: WorkspaceSettings;
  fearGreed: FearGreedIndex | null;
  onNavigate: (view: AppView) => void;
  onSelectAsset: (asset: MarketAsset) => void;
  onOpenCalculator: (signal: TradeSignal) => void;
  onValidateSignal: (signal: TradeSignal) => void;
  onToggleChecklist: (stepId: string) => void;
  onOpenOnboarding: () => void;
};

const ONBOARDING_STEPS = [
  { id: 'profile', label: 'Configurar banca e percentual de proteção', view: 'settings' as AppView },
  { id: 'signal', label: 'Revisar os sinais de maior convergência do dia', view: 'signals' as AppView },
  { id: 'calc', label: 'Simular seu primeiro lote na Trava de Risco', view: 'risk' as AppView },
  { id: 'concierge', label: 'Validar dúvidas com o Concierge Estratégico', view: 'concierge' as AppView },
];

export function DashboardView({
  profile,
  assets,
  signals,
  latestReport,
  journal,
  settings,
  fearGreed,
  onNavigate,
  onSelectAsset,
  onOpenCalculator,
  onValidateSignal,
  onToggleChecklist,
  onOpenOnboarding,
}: DashboardViewProps) {
  const [news, setNews] = useState<MarketNewsItem[]>([]);
  const [newsUpdatedAt, setNewsUpdatedAt] = useState<string | null>(null);
  const [loadingNews, setLoadingNews] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const loadNews = () => {
      fetch('/api/market/news?limit=5')
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('news'))))
        .then((data: { items?: MarketNewsItem[]; updatedAt?: string }) => {
          if (!cancelled && Array.isArray(data.items)) {
            setNews(data.items);
            if (data.updatedAt) setNewsUpdatedAt(data.updatedAt);
          }
        })
        .catch(() => {
          // Preserve existing headlines on transient glitch
        })
        .finally(() => {
          if (!cancelled) setLoadingNews(false);
        });
    };
    loadNews();
    const timer = setInterval(loadNews, 2 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const activeSignals = signals.filter((s) => s.status === 'ATIVO' || s.status === 'AGUARDANDO');
  const avgConsensus =
    activeSignals.length > 0
      ? Math.round(
          activeSignals.reduce((acc, s) => acc + s.consensusPct, 0) / activeSignals.length
        )
      : 0;
  const maxRiskAmount = (profile.bankroll * profile.riskPerTradePct) / 100;
  const closedTrades = journal.filter((t) => t.status !== 'ABERTA');
  const netPnl = closedTrades.reduce((acc, t) => acc + t.pnlAmount, 0);

  const consensusChartData = assets.slice(0, 7).map((a) => {
    const total = Math.max(1, a.sourcesAgreeing + a.sourcesNeutral + a.sourcesDiverging);
    return {
      symbol: a.symbol,
      convergentes: Math.round((a.sourcesAgreeing / total) * 100),
      neutras: Math.round((a.sourcesNeutral / total) * 100),
      divergentes: Math.round((a.sourcesDiverging / total) * 100),
    };
  });

  const checklistCompletedCount = ONBOARDING_STEPS.filter((s) =>
    profile.checklistDone.includes(s.id)
  ).length;

  const firstName = profile.name.split(' ')[0] || 'Membro';

  return (
    <div className="space-y-8">
      {settings.announcementActive && settings.announcementText && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-white/[0.07] text-xs text-zinc-300">
          <p>{settings.announcementText}</p>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-yellow-400 hover:text-yellow-300 font-medium whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            Abrir briefing →
          </button>
        </div>
      )}

      {/* Architectural Hero Banner */}
      <section className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#111114]">
        <img
          src="/src/assets/images/atlas_hero_banner_1797879161493.jpg"
          alt="Ambiente institucional Atlas Club"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0A0A0B]/95 via-[#0A0A0B]/80 to-[#0A0A0B]/35" />
        <div className="relative z-10 p-6 sm:p-8 lg:p-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-xs text-yellow-400 font-medium">
              Raio-X Global · Dados ao vivo: Wall St., TradingView e Livros L2
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold text-zinc-100 tracking-tight text-balance">
              Bem-vindo, {firstName}. Onde as instituições convergem hoje.
            </h2>
            <p className="text-sm text-zinc-300 leading-relaxed max-w-xl">
              {latestReport
                ? latestReport.executiveSummary
                : 'Acompanhe o fluxo institucional consolidado, sinais filtrados com entrada, alvo e stop técnico e proteção de banca em tempo real.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('signals')}
              className="px-5 py-2.5 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 transition-colors whitespace-nowrap cursor-pointer"
            >
              Ver Sinais Filtrados
            </button>
            <button
              type="button"
              onClick={() => onNavigate('concierge')}
              className="px-4 py-2.5 rounded-lg border border-white/15 bg-black/40 text-zinc-100 text-xs font-medium hover:bg-white/[0.08] transition-colors whitespace-nowrap cursor-pointer"
            >
              Falar com Concierge
            </button>
          </div>
        </div>
      </section>

      {/* 4-column KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-5">
          <p className="text-xs text-zinc-400">Sinais ativos</p>
          <p className="text-2xl font-mono font-semibold tabular-nums text-zinc-100 mt-2">
            {activeSignals.length}
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            {signals.filter((s) => s.direction === 'COMPRA').length} compra ·{' '}
            {signals.filter((s) => s.direction === 'VENDA').length} venda
          </p>
        </div>

        <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-5">
          <p className="text-xs text-zinc-400">Consenso médio</p>
          <p className="text-2xl font-mono font-semibold tabular-nums text-yellow-400 mt-2">
            {avgConsensus}%
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            {fearGreed
              ? `Medo & Ganância Cripto: ${fearGreed.value} (${fearGreed.classificationPt})`
              : 'Wall St. + 20 indicadores técnicos'}
          </p>
        </div>

        <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-5">
          <p className="text-xs text-zinc-400">Trava de risco por ordem</p>
          <p className="text-2xl font-mono font-semibold tabular-nums text-zinc-100 mt-2">
            {formatMoney(maxRiskAmount, profile.currency)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            {profile.riskPerTradePct}% de {formatMoney(profile.bankroll, profile.currency)}
          </p>
        </div>

        <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-5">
          <p className="text-xs text-zinc-400">Resultado do diário</p>
          <p
            className={`text-2xl font-mono font-semibold tabular-nums mt-2 ${
              netPnl > 0 ? 'text-emerald-400' : netPnl < 0 ? 'text-rose-400' : 'text-zinc-100'
            }`}
          >
            {netPnl > 0 ? '+' : ''}
            {formatMoney(netPnl, profile.currency)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            {closedTrades.length} {closedTrades.length === 1 ? 'operação fechada' : 'operações fechadas'}
          </p>
        </div>
      </section>

      {/* Main 2-column grid */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Top Signals Table */}
        <div className="xl:col-span-2 bg-[#111114] border border-white/[0.07] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">Maiores convergências do dia</h3>
              <p className="text-xs text-zinc-500">Clique em um ativo para abrir gráfico, cálculo de lote ou validação.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('signals')}
              className="text-xs font-medium text-yellow-400 hover:text-yellow-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Ver todos</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] font-medium text-zinc-500">
                  <th className="py-3 pl-6 pr-3">Ativo</th>
                  <th className="py-3 px-3">Viés</th>
                  <th className="py-3 px-3 text-right">Entrada</th>
                  <th className="py-3 px-3 text-right">Alvo 1</th>
                  <th className="py-3 px-3 text-right">Consenso</th>
                  <th className="py-3 pl-3 pr-6 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-xs">
                {activeSignals.slice(0, 5).map((sig) => {
                  const assetMatch = assets.find((a) => a.symbol === sig.symbol);
                  const dec = assetMatch?.decimals ?? (sig.entryPrice < 10 ? 4 : 2);
                  const cur = assetMatch?.currency ?? 'USD';
                  return (
                    <tr key={sig.id} className="hover:bg-white/[0.025] transition-colors h-12">
                      <td className="pl-6 pr-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => assetMatch && onSelectAsset(assetMatch)}
                          className="flex items-center gap-2.5 text-left group cursor-pointer"
                        >
                          {assetMatch && <AssetLogo asset={assetMatch} size="sm" />}
                          <div>
                            <p className="font-semibold text-zinc-100 group-hover:text-yellow-300 transition-colors">
                              {sig.symbol}
                            </p>
                            <p className="text-[11px] text-zinc-500">{sig.timeframe}</p>
                          </div>
                        </button>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {sig.direction === 'COMPRA' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                            <ArrowUpRight className="w-3.5 h-3.5" />
                            Compra
                          </span>
                        ) : sig.direction === 'VENDA' ? (
                          <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
                            <ArrowDownRight className="w-3.5 h-3.5" />
                            Venda
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
                            <Minus className="w-3.5 h-3.5" />
                            Neutro
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-200 whitespace-nowrap">
                        {formatPrice(sig.entryPrice, cur, dec)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-400 whitespace-nowrap">
                        {formatPrice(sig.tp1, cur, dec)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-yellow-400 whitespace-nowrap">
                        {sig.consensusPct}%
                      </td>
                      <td className="pl-3 pr-6 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => onOpenCalculator(sig)}
                            className="text-zinc-300 hover:text-yellow-300 font-medium cursor-pointer"
                          >
                            Lote
                          </button>
                          <button
                            type="button"
                            onClick={() => onValidateSignal(sig)}
                            className="text-zinc-500 hover:text-zinc-100 cursor-pointer"
                          >
                            Validar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {activeSignals.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-zinc-500">
                      Nenhum sinal ativo no momento. Use o Rastreador para gerar análises ao vivo.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* First-steps Checklist */}
        <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">Primeiros passos</h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                {checklistCompletedCount} de {ONBOARDING_STEPS.length} concluídos
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="text-xs text-yellow-400 hover:text-yellow-300 font-medium cursor-pointer whitespace-nowrap"
            >
              Assistente
            </button>
          </div>

          <div className="h-1 w-full bg-white/[0.07] rounded-full overflow-hidden">
            <div
              className="h-full bg-yellow-400 transition-all duration-300"
              style={{ width: `${(checklistCompletedCount / ONBOARDING_STEPS.length) * 100}%` }}
            />
          </div>

          <div className="space-y-3">
            {ONBOARDING_STEPS.map((step) => {
              const done = profile.checklistDone.includes(step.id);
              return (
                <div key={step.id} className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleChecklist(step.id)}
                    aria-label={done ? 'Desmarcar etapa' : 'Concluir etapa'}
                    className="mt-0.5 shrink-0 cursor-pointer text-zinc-500 hover:text-yellow-400 transition-colors"
                  >
                    {done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Circle className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(step.view)}
                    className={`text-left text-xs leading-relaxed cursor-pointer transition-colors ${
                      done ? 'text-zinc-500 line-through' : 'text-zinc-200 hover:text-yellow-300'
                    }`}
                  >
                    {step.label}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-white/[0.07] flex items-center gap-3">
            <img
              src={lunaAvatar}
              alt="Luna — Analista IA 24/7"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-cover border border-yellow-400/25 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-zinc-100">Luna · Analista IA 24/7</p>
              <p className="text-[11px] text-zinc-500 truncate">Validação de ordens e trava de risco</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('concierge')}
              className="text-xs text-yellow-400 hover:text-yellow-300 font-medium whitespace-nowrap cursor-pointer"
            >
              Chamar
            </button>
          </div>
        </div>
      </section>

      {/* Institutional Convergence Chart + Quick Live Markets */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-[#111114] border border-white/[0.07] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">Distribuição de consenso por ativo (%)</h3>
              <p className="text-xs text-zinc-500">Percentual real de indicadores / analistas favoráveis, neutros e divergentes</p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-zinc-400">
              <span>■ <span className="text-zinc-300">Compra</span></span>
              <span>■ <span className="text-zinc-400">Neutro</span></span>
              <span>■ <span className="text-zinc-500">Venda</span></span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={consensusChartData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
              >
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: '#71717A', fontFamily: 'Poppins, sans-serif' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="symbol"
                  width={68}
                  tick={{ fontSize: 11, fill: '#E4E4E7', fontFamily: 'Poppins, sans-serif' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                  contentStyle={{
                    backgroundColor: '#111114',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'Poppins, sans-serif',
                  }}
                />
                <Bar dataKey="convergentes" stackId="a" fill="#FACC15" radius={[0, 0, 0, 0]} barSize={16} />
                <Bar dataKey="neutras" stackId="a" fill="#52525B" barSize={16} />
                <Bar dataKey="divergentes" stackId="a" fill="#27272A" radius={[0, 4, 4, 0]} barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Market Pulse List */}
        <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-100">Pulso de preços</h3>
            <button
              type="button"
              onClick={() => onNavigate('screener')}
              className="text-xs text-yellow-400 hover:text-yellow-300 font-medium cursor-pointer"
            >
              Rastreador →
            </button>
          </div>

          <div className="divide-y divide-white/[0.05]">
            {assets.slice(0, 7).map((asset) => {
              const positive = asset.change24hPct >= 0;
              return (
                <button
                  key={asset.symbol}
                  type="button"
                  onClick={() => onSelectAsset(asset)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AssetLogo asset={asset} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-100">{asset.symbol}</p>
                      <p className="text-[11px] text-zinc-500 truncate">{asset.displayName}</p>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p className="text-xs text-zinc-100">
                      {formatPrice(asset.price, asset.currency, asset.decimals)}
                    </p>
                    <p className={`text-[11px] ${positive ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {positive ? '+' : ''}
                      {asset.change24hPct.toFixed(2)}%
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Live Global News Feed */}
      <section className="bg-[#111114] border border-white/[0.07] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">Notícias globais em tempo real</h3>
            <p className="text-xs text-zinc-500">
              Manchetes internacionais recentes de macro, Wall Street, câmbio, ouro e cripto
              {newsUpdatedAt
                ? ` · sincronizado às ${new Date(newsUpdatedAt).toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : '.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-xs font-medium text-yellow-400 hover:text-yellow-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Relatórios Diários</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="divide-y divide-white/[0.05]">
          {loadingNews && (
            <p className="px-6 py-6 text-xs text-zinc-500">Carregando manchetes recentes do mercado...</p>
          )}
          {!loadingNews && news.length === 0 && (
            <p className="px-6 py-6 text-xs text-zinc-500">
              Sincronizando novas manchetes internacionais automaticamente...
            </p>
          )}
          {news.map((item) => {
            const pubDate = new Date(item.publishedAt);
            const timeLabel = pubDate.toLocaleTimeString('pt-BR', {
              hour: '2-digit',
              minute: '2-digit',
            });
            const dateLabel = pubDate.toLocaleDateString('pt-BR', {
              day: '2-digit',
              month: '2-digit',
            });
            return (
              <a
                key={item.url}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-6 py-3.5 flex items-start justify-between gap-4 hover:bg-white/[0.025] transition-colors group"
              >
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm text-zinc-200 group-hover:text-yellow-300 transition-colors leading-snug">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-1 tabular-nums">
                    {item.source} · {formatRelativeTime(item.publishedAt)} ({dateLabel} {timeLabel})
                  </p>
                </div>
                <ExternalLink className="w-4 h-4 text-zinc-600 group-hover:text-yellow-400 shrink-0 mt-0.5 transition-colors" />
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
}
