import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ExternalLink,
  Loader2,
  Minus,
  RefreshCw,
} from 'lucide-react';
import type { DailyReport } from '../types';

type ReportsViewProps = {
  reports: DailyReport[];
  onReportGenerated: (report: DailyReport) => void;
  onJumpToSymbol: (symbol: string) => void;
};

const REPORT_STALE_MS = 30 * 60_000;

function formatRelativeAge(isoDate: string, nowMs: number): string {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.max(0, Math.floor((nowMs - ts) / 60_000));
  if (diffMin < 1) return 'agora mesmo';
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHrs = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  return remMin > 0 ? `há ${diffHrs}h ${remMin}m` : `há ${diffHrs}h`;
}

function formatTimeBr(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function isReportFresh(report: DailyReport | undefined, nowMs: number): boolean {
  if (!report || !report.isLiveGenerated) return false;
  const createdMs = Date.parse(report.createdAt);
  if (!Number.isFinite(createdMs)) return false;
  const todayIso = new Date(nowMs).toISOString().slice(0, 10);
  return report.date === todayIso && nowMs - createdMs < REPORT_STALE_MS;
}

export function ReportsView({
  reports,
  onReportGenerated,
  onJumpToSymbol,
}: ReportsViewProps) {
  const [selectedId, setSelectedId] = useState<string>(reports[0]?.id || '');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const prevTopIdRef = useRef<string>(reports[0]?.id || '');
  const lastAutoAttemptRef = useRef<number>(0);
  const generatingRef = useRef(false);

  const activeReport = reports.find((r) => r.id === selectedId) || reports[0];

  // Keep relative freshness label accurate every 30s
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Automatically follow the newest report when SSE/refresh replaces today's edition
  useEffect(() => {
    const topId = reports[0]?.id || '';
    if (!topId) return;
    if (!selectedId || selectedId === prevTopIdRef.current) {
      setSelectedId(topId);
    }
    prevTopIdRef.current = topId;
  }, [reports, selectedId]);

  const requestReportRefresh = useCallback(
    async (force: boolean) => {
      if (generatingRef.current) return;
      generatingRef.current = true;
      setGenerating(true);
      setError('');

      try {
        const res = await fetch('/api/intelligence/daily-report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ force }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Falha ao sincronizar briefing do dia.');
        const created = data as DailyReport;
        if (created?.id) {
          onReportGenerated(created);
          setSelectedId(created.id);
          setNowMs(Date.now());
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao sincronizar relatório.');
      } finally {
        generatingRef.current = false;
        setGenerating(false);
      }
    },
    [onReportGenerated]
  );

  // Automatically refresh if latest live report is missing or older than 30 minutes
  useEffect(() => {
    const latest = reports[0];
    if (isReportFresh(latest, nowMs)) return;
    if (Date.now() - lastAutoAttemptRef.current < 5 * 60_000) return;
    lastAutoAttemptRef.current = Date.now();
    requestReportRefresh(false);
  }, [reports, nowMs, requestReportRefresh]);

  const latestReport = reports[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">Briefings Matinais de Liquidez</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Análise macroeconômica, cotações ao vivo e notícias globais atualizados automaticamente a cada 30 minutos.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {latestReport && !generating && (
            <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
              Atualizado às {formatTimeBr(latestReport.createdAt)} · {formatRelativeAge(latestReport.createdAt, nowMs)}
            </span>
          )}
          <button
            type="button"
            onClick={() => requestReportRefresh(true)}
            disabled={generating}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-yellow-400/15 text-yellow-300 border border-yellow-400/30 hover:bg-yellow-400/25 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {generating ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Atualizando...</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Atualizar agora</span>
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Archive List */}
        <aside className="lg:col-span-4 bg-[#111114] border border-white/[0.07] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.07]">
            <p className="text-xs font-medium text-zinc-400">Edições disponíveis ({reports.length})</p>
          </div>
          <div className="divide-y divide-white/[0.05] max-h-[520px] overflow-y-auto">
            {reports.map((rep) => {
              const selected = activeReport?.id === rep.id;
              return (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => setSelectedId(rep.id)}
                  className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                    selected ? 'bg-yellow-400/10' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <p className="text-[11px] font-mono tabular-nums text-zinc-500">
                    {new Date(rep.createdAt).toLocaleDateString('pt-BR')} · {formatTimeBr(rep.createdAt)} · {rep.sentiment}
                  </p>
                  <p
                    className={`text-sm font-medium mt-1 leading-snug ${
                      selected ? 'text-yellow-300' : 'text-zinc-200'
                    }`}
                  >
                    {rep.title}
                  </p>
                  {rep.isLiveGenerated && (
                    <p className="text-[11px] text-emerald-400/90 mt-1">
                      Tempo real · {formatRelativeAge(rep.createdAt, nowMs)}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Active Report Reader */}
        <article className="lg:col-span-8 bg-[#111114] border border-white/[0.07] rounded-xl p-6 sm:p-8 space-y-7">
          {activeReport ? (
            <>
              <header className="space-y-2 pb-6 border-b border-white/[0.07]">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-zinc-500">
                  <span className="font-mono tabular-nums">
                    {new Date(activeReport.createdAt).toLocaleDateString('pt-BR', {
                      weekday: 'long',
                      day: '2-digit',
                      month: 'long',
                      year: 'numeric',
                    })}{' '}
                    às {formatTimeBr(activeReport.createdAt)}
                  </span>
                  <span>·</span>
                  <span
                    className={
                      activeReport.sentiment === 'Risk-On'
                        ? 'text-emerald-400 font-medium'
                        : activeReport.sentiment === 'Risk-Off'
                        ? 'text-rose-400 font-medium'
                        : 'text-amber-400 font-medium'
                    }
                  >
                    Sentimento: {activeReport.sentiment}
                  </span>
                </div>
                <h3 className="text-xl sm:text-2xl font-semibold text-zinc-100 leading-tight text-balance">
                  {activeReport.title}
                </h3>
              </header>

              <section className="space-y-2">
                <h4 className="text-xs font-medium text-yellow-400">Resumo Executivo</h4>
                <p className="text-sm text-zinc-200 leading-relaxed max-w-prose">
                  {activeReport.executiveSummary}
                </p>
              </section>

              {activeReport.liquidityAnalysis && (
                <section className="space-y-2 pt-5 border-t border-white/[0.06]">
                  <h4 className="text-xs font-medium text-zinc-400">Análise de Volume & Liquidez</h4>
                  <p className="text-sm text-zinc-300 leading-relaxed max-w-prose">
                    {activeReport.liquidityAnalysis}
                  </p>
                </section>
              )}

              {activeReport.institutionalFlows.length > 0 && (
                <section className="space-y-2.5 pt-5 border-t border-white/[0.06]">
                  <h4 className="text-xs font-medium text-zinc-400">Fluxo Institucional Observado</h4>
                  <ul className="space-y-2 text-sm text-zinc-300 leading-relaxed">
                    {activeReport.institutionalFlows.map((flow, i) => (
                      <li key={i} className="flex gap-2.5">
                        <span className="text-yellow-400 font-mono text-xs pt-0.5">
                          0{i + 1}.
                        </span>
                        <span>{flow}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {activeReport.volatilityAlerts.length > 0 && (
                <section className="space-y-3 pt-5 border-t border-white/[0.06]">
                  <h4 className="text-xs font-medium text-zinc-400">Alertas de Volatilidade & Agenda Macro</h4>
                  <div className="divide-y divide-white/[0.05] border border-white/[0.06] rounded-lg overflow-hidden">
                    {activeReport.volatilityAlerts.map((alert, i) => (
                      <div
                        key={i}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs bg-[#0E0E11]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                            {alert.time}
                          </span>
                          <span className="text-zinc-200 truncate">{alert.event}</span>
                        </div>
                        <span
                          className={`font-medium shrink-0 ${
                            alert.impact === 'Alto' ? 'text-rose-400' : 'text-amber-400'
                          }`}
                        >
                          {alert.region} · Impacto {alert.impact}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {activeReport.topIdeas.length > 0 && (
                <section className="space-y-3 pt-5 border-t border-white/[0.06]">
                  <h4 className="text-xs font-medium text-zinc-400">Ativos em Destaque</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activeReport.topIdeas.map((idea, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => onJumpToSymbol(idea.symbol)}
                        className="text-left p-4 rounded-lg bg-[#15151A] border border-white/[0.07] hover:border-yellow-400/40 transition-colors cursor-pointer space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-zinc-100">{idea.symbol}</span>
                          {idea.bias === 'COMPRA' ? (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-medium">
                              <ArrowUpRight className="w-3.5 h-3.5" /> Compra
                            </span>
                          ) : idea.bias === 'VENDA' ? (
                            <span className="inline-flex items-center gap-1 text-xs text-rose-400 font-medium">
                              <ArrowDownRight className="w-3.5 h-3.5" /> Venda
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-amber-400 font-medium">
                              <Minus className="w-3.5 h-3.5" /> Neutro
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">{idea.note}</p>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {activeReport.sources.length > 0 && (
                <section className="space-y-2 pt-5 border-t border-white/[0.06]">
                  <h4 className="text-xs font-medium text-zinc-400">Fontes consultadas</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {activeReport.sources.map((src, i) => (
                      <a
                        key={i}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs text-yellow-400/90 hover:text-yellow-300 truncate"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{src.title || src.url}</span>
                      </a>
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : (
            <p className="text-sm text-zinc-500">
              Sincronizando o briefing institucional de liquidez automaticamente...
            </p>
          )}
        </article>
      </div>
    </div>
  );
}
