import { useCallback, useEffect, useState } from 'react';
import {
  BASE_ASSETS_CATALOG,
  DEFAULT_SETTINGS,
  INITIAL_REPORTS,
  INITIAL_SIGNALS,
  INITIAL_TICKETS,
} from './data/seed';
import type {
  AppView,
  AssetAIAnalysis,
  ConciergeChatMessage,
  DailyReport,
  FearGreedIndex,
  JournalTrade,
  MarketAsset,
  SupportTicket,
  TradeSignal,
  UserProfile,
  WorkspaceSettings,
} from './types';
import { AssetDetailDrawer } from './components/AssetDetailDrawer';
import { AdminView } from './components/AdminView';
import { CommandPalette } from './components/CommandPalette';
import { ConciergeView } from './components/ConciergeView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { JournalView } from './components/JournalView';
import { OnboardingModal } from './components/OnboardingModal';
import { ReportsView } from './components/ReportsView';
import {
  type CalculatorPreset,
  RiskCalculatorView,
} from './components/RiskCalculatorView';
import { ScreenerView } from './components/ScreenerView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { SignalsView } from './components/SignalsView';
import { TopBar } from './components/TopBar';

const STORAGE_PROFILE_KEY = 'atlas_club_profile_v1';
const STORAGE_JOURNAL_KEY = 'atlas_club_journal_v1';
const STORAGE_CHAT_KEY = 'atlas_club_concierge_chat_v1';

function createDefaultProfile(): UserProfile {
  return {
    clientId: `atlas-${Math.random().toString(36).slice(2, 10)}`,
    name: 'Membro Atlas Club',
    email: '',
    bankroll: 10000,
    currency: 'USD',
    riskPerTradePct: 1,
    favoriteMarkets: ['Criptomoedas', 'Forex & Moedas', 'Ouro & Commodities', 'Ações EUA'],
    experienceLevel: 'Intermediário',
    trialStartedAt: new Date().toISOString(),
    onboardingCompleted: false,
    checklistDone: [],
    favoriteSymbols: ['BTC/USD', 'XAU/USD', 'NVDA'],
  };
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const INITIAL_CHAT: ConciergeChatMessage[] = [
  {
    id: 'welcome-concierge-1',
    role: 'assistant',
    content:
      'Olá! Sou Luna, sua Analista IA 24/7 no Atlas Club Intelligence.\n\nEstou disponível a qualquer hora para revisar sinais, calcular sua Trava de Risco de acordo com sua banca e ajudar você a executar com calma e critério. Como posso ajudar agora?',
    createdAt: new Date().toISOString(),
  },
];

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  const [profile, setProfile] = useState<UserProfile>(() =>
    loadJson(STORAGE_PROFILE_KEY, createDefaultProfile())
  );
  const [journal, setJournal] = useState<JournalTrade[]>(() =>
    loadJson(STORAGE_JOURNAL_KEY, [])
  );
  const [chatMessages, setChatMessages] = useState<ConciergeChatMessage[]>(() => {
    const saved = loadJson(STORAGE_CHAT_KEY, INITIAL_CHAT);
    return saved.map((msg) =>
      msg.id === 'welcome-concierge-1' && msg.content.includes('João Diretor')
        ? { ...msg, content: INITIAL_CHAT[0].content }
        : msg
    );
  });

  // Server-synced state
  const [assets, setAssets] = useState<MarketAsset[]>(() =>
    BASE_ASSETS_CATALOG.map((a) => ({ ...a, updatedAt: new Date().toISOString() }))
  );
  const [liveCount, setLiveCount] = useState(0);
  const [fearGreed, setFearGreed] = useState<FearGreedIndex | null>(null);
  const [lastUpdatedIso, setLastUpdatedIso] = useState(new Date().toISOString());
  const [signals, setSignals] = useState<TradeSignal[]>(INITIAL_SIGNALS);
  const [reports, setReports] = useState<DailyReport[]>(INITIAL_REPORTS);
  const [tickets, setTickets] = useState<SupportTicket[]>(INITIAL_TICKETS);
  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);

  // Contextual UI state
  const [selectedAsset, setSelectedAsset] = useState<MarketAsset | null>(null);
  const [calcPreset, setCalcPreset] = useState<CalculatorPreset | null>(null);
  const [pendingConciergeContext, setPendingConciergeContext] = useState<{
    text: string;
    symbol?: string;
  } | null>(null);
  const [conciergeTab, setConciergeTab] = useState<'ia' | 'tickets' | 'recursos'>('ia');
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  }, []);

  // Persist local profile, journal & chat
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile));
    } catch {}
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_JOURNAL_KEY, JSON.stringify(journal));
    } catch {}
  }, [journal]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CHAT_KEY, JSON.stringify(chatMessages.slice(-40)));
    } catch {}
  }, [chatMessages]);

  // Bootstrap real market quotes + persisted store from server
  useEffect(() => {
    let cancelled = false;
    fetch('/api/bootstrap')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || cancelled) return;
        if (Array.isArray(data.assets) && data.assets.length > 0) setAssets(data.assets);
        if (typeof data.liveCount === 'number') setLiveCount(data.liveCount);
        if (data.fearGreed) setFearGreed(data.fearGreed);
        if (data.quotesFetchedAt) setLastUpdatedIso(data.quotesFetchedAt);
        if (Array.isArray(data.signals)) setSignals(data.signals);
        if (Array.isArray(data.reports)) setReports(data.reports);
        if (Array.isArray(data.tickets)) setTickets(data.tickets);
        if (data.settings) setSettings(data.settings);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Continuous Real-Time SSE stream (quotes + auto-generated daily briefings)
  useEffect(() => {
    const stream = new EventSource('/api/stream/quotes');

    const handleQuotes = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data) as {
          assets?: MarketAsset[];
          liveCount?: number;
          fetchedAt?: string;
          fearGreed?: FearGreedIndex | null;
        };
        if (Array.isArray(data.assets) && data.assets.length > 0) {
          const incoming = data.assets;
          const bySymbol = new Map(incoming.map((a) => [a.symbol.toUpperCase(), a]));
          setAssets((prev) => {
            const customExtras = prev.filter(
              (a) => a.isCustomLookup && !bySymbol.has(a.symbol.toUpperCase())
            );
            return [...customExtras, ...incoming];
          });
          setSelectedAsset((prev) => {
            if (!prev) return null;
            return bySymbol.get(prev.symbol.toUpperCase()) ?? prev;
          });
        }
        if (typeof data.liveCount === 'number') setLiveCount(data.liveCount);
        if (data.fearGreed) setFearGreed(data.fearGreed);
        if (data.fetchedAt) setLastUpdatedIso(data.fetchedAt);
      } catch {
        // Ignore malformed frame
      }
    };

    const handleReport = (ev: MessageEvent) => {
      try {
        const rep = JSON.parse(ev.data) as DailyReport;
        if (rep?.id) {
          setReports((prev) => {
            const withoutReplaced = prev.filter(
              (r) =>
                r.id !== rep.id &&
                !(rep.isLiveGenerated && r.isLiveGenerated && r.date === rep.date)
            );
            return [rep, ...withoutReplaced];
          });
        }
      } catch {
        // Ignore malformed frame
      }
    };

    stream.addEventListener('quotes', handleQuotes);
    stream.addEventListener('report', handleReport);

    return () => {
      stream.removeEventListener('quotes', handleQuotes);
      stream.removeEventListener('report', handleReport);
      stream.close();
    };
  }, []);

  // Keyboard shortcut Ctrl+K / Cmd+K
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const updateProfile = useCallback((updates: Partial<UserProfile>) => {
    setProfile((prev) => ({ ...prev, ...updates }));
  }, []);

  const handleAssetLookedUp = useCallback(
    (asset: MarketAsset) => {
      setAssets((prev) => {
        if (prev.some((a) => a.symbol.toUpperCase() === asset.symbol.toUpperCase())) {
          return prev.map((a) =>
            a.symbol.toUpperCase() === asset.symbol.toUpperCase() ? asset : a
          );
        }
        return [asset, ...prev];
      });
      showToast(`${asset.symbol} carregado ao vivo na plataforma.`);
    },
    [showToast]
  );

  const toggleFavoriteSymbol = useCallback((symbol: string) => {
    setProfile((prev) => {
      const exists = prev.favoriteSymbols.includes(symbol);
      return {
        ...prev,
        favoriteSymbols: exists
          ? prev.favoriteSymbols.filter((s) => s !== symbol)
          : [...prev.favoriteSymbols, symbol],
      };
    });
  }, []);

  const toggleChecklist = useCallback((stepId: string) => {
    setProfile((prev) => {
      const done = prev.checklistDone.includes(stepId);
      return {
        ...prev,
        checklistDone: done
          ? prev.checklistDone.filter((x) => x !== stepId)
          : [...prev.checklistDone, stepId],
      };
    });
  }, []);

  const openCalculatorWithPreset = useCallback((preset: CalculatorPreset) => {
    setCalcPreset(preset);
    setSelectedAsset(null);
    setActiveView('risk');
  }, []);

  const openCalculatorFromSignal = useCallback(
    (sig: TradeSignal) => {
      openCalculatorWithPreset({
        symbol: sig.symbol,
        direction: sig.direction === 'VENDA' ? 'VENDA' : 'COMPRA',
        entryPrice: sig.entryPrice,
        stopLoss: sig.stopLoss,
        targetPrice: sig.tp1,
      });
    },
    [openCalculatorWithPreset]
  );

  const openConciergeWithContext = useCallback((text: string, symbol?: string) => {
    setPendingConciergeContext({ text, symbol });
    setConciergeTab('ia');
    setSelectedAsset(null);
    setActiveView('concierge');
  }, []);

  const addJournalTrade = useCallback(
    (trade: Omit<JournalTrade, 'id'>) => {
      const created: JournalTrade = {
        ...trade,
        id: `trd-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      };
      setJournal((prev) => [created, ...prev]);
      showToast(`${trade.symbol} registrado no Meu Diário.`);
    },
    [showToast]
  );

  const logSignalToJournal = useCallback(
    (sig: TradeSignal) => {
      const riskAmount = (profile.bankroll * profile.riskPerTradePct) / 100;
      const stopDist = Math.abs(sig.entryPrice - sig.stopLoss) || 1;
      const size = Number((riskAmount / stopDist).toFixed(4));
      addJournalTrade({
        symbol: sig.symbol,
        direction: sig.direction === 'VENDA' ? 'VENDA' : 'COMPRA',
        entryPrice: sig.entryPrice,
        stopLoss: sig.stopLoss,
        targetPrice: sig.tp1,
        positionSize: size,
        riskAmount: Number(riskAmount.toFixed(2)),
        pnlAmount: 0,
        status: 'ABERTA',
        notes: `Sinal Atlas Club (${sig.consensusPct}% consenso · ${sig.timeframe})`,
        openedAt: new Date().toISOString(),
      });
    },
    [profile.bankroll, profile.riskPerTradePct, addJournalTrade]
  );

  const publishAnalysisAsSignal = useCallback(
    async (analysis: AssetAIAnalysis, asset: MarketAsset) => {
      try {
        const res = await fetch('/api/signals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: asset.symbol,
            displayName: asset.displayName,
            assetClass: asset.assetClass,
            direction: analysis.bias,
            timeframe: analysis.timeframe,
            entryPrice: analysis.suggestedEntry,
            stopLoss: analysis.suggestedStop,
            tp1: analysis.suggestedTarget1,
            tp2: analysis.suggestedTarget2,
            consensusPct: analysis.convictionPct,
            thesis: `${analysis.headline}. ${analysis.executiveSummary}`,
            catalysts: analysis.macroCatalysts,
            author: 'Raio-X IA Verificado',
            origin: 'IA',
            sources: analysis.sources,
          }),
        });
        if (!res.ok) throw new Error('Falha ao salvar sinal');
        const created = (await res.json()) as TradeSignal;
        setSignals((prev) => [created, ...prev]);
        showToast(`Sinal de ${asset.symbol} salvo em Sinais Filtrados.`);
      } catch {
        showToast('Não foi possível salvar o sinal agora.');
      }
    },
    [showToast]
  );

  const activeSignalsCount = signals.filter(
    (s) => s.status === 'ATIVO' || s.status === 'AGUARDANDO'
  ).length;
  const openTicketsCount = tickets.filter(
    (t) => t.status === 'ABERTO' || t.status === 'EM_ANALISE'
  ).length;

  const primaryTopAction =
    activeView === 'risk'
      ? { label: 'Ver Sinais', onClick: () => setActiveView('signals') }
      : activeView === 'concierge'
      ? { label: 'Trava de Risco', onClick: () => setActiveView('risk') }
      : { label: 'Falar c/ Concierge', onClick: () => { setConciergeTab('ia'); setActiveView('concierge'); } };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#0A0A0B] text-zinc-100 flex">
        <Sidebar
          activeView={activeView}
          onSelectView={(v) => {
            if (v === 'concierge') setConciergeTab('ia');
            setActiveView(v);
          }}
          profile={profile}
          openTicketsCount={openTicketsCount}
          activeSignalsCount={activeSignalsCount}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          <TopBar
            activeView={activeView}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onOpenCommand={() => setCommandOpen(true)}
            lastUpdatedIso={lastUpdatedIso}
            liveCount={liveCount}
            totalAssets={assets.length}
            primaryActionLabel={primaryTopAction.label}
            onPrimaryAction={primaryTopAction.onClick}
          />

          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-[1440px] w-full mx-auto">
            {activeView === 'dashboard' && (
              <DashboardView
                profile={profile}
                assets={assets}
                signals={signals}
                latestReport={reports[0]}
                journal={journal}
                settings={settings}
                fearGreed={fearGreed}
                onNavigate={setActiveView}
                onSelectAsset={setSelectedAsset}
                onOpenCalculator={openCalculatorFromSignal}
                onValidateSignal={(sig) =>
                  openConciergeWithContext(
                    `Sinal ${sig.symbol} (${sig.direction}) | Entrada ${sig.entryPrice} | Stop ${sig.stopLoss} | Alvo 1 ${sig.tp1} | Alvo 2 ${sig.tp2} | Consenso ${sig.consensusPct}%.`,
                    sig.symbol
                  )
                }
                onToggleChecklist={toggleChecklist}
                onOpenOnboarding={() => setOnboardingOpen(true)}
              />
            )}

            {activeView === 'signals' && (
              <SignalsView
                signals={signals}
                assets={assets}
                favoriteSymbols={profile.favoriteSymbols}
                onToggleFavorite={toggleFavoriteSymbol}
                onOpenCalculator={openCalculatorFromSignal}
                onValidateWithConcierge={(sig) =>
                  openConciergeWithContext(
                    `Sinal ${sig.symbol} (${sig.direction}) | Entrada ${sig.entryPrice} | Stop ${sig.stopLoss} | TP1 ${sig.tp1} | Consenso ${sig.consensusPct}%.`,
                    sig.symbol
                  )
                }
                onLogToJournal={logSignalToJournal}
                onSelectAsset={setSelectedAsset}
              />
            )}

            {activeView === 'screener' && (
              <ScreenerView
                assets={assets}
                favoriteSymbols={profile.favoriteSymbols}
                onToggleFavorite={toggleFavoriteSymbol}
                onSelectAsset={setSelectedAsset}
                onAssetLookedUp={handleAssetLookedUp}
              />
            )}

            {activeView === 'reports' && (
              <ReportsView
                reports={reports}
                onReportGenerated={(rep) => {
                  setReports((prev) => {
                    const withoutReplaced = prev.filter(
                      (r) =>
                        r.id !== rep.id &&
                        !(rep.isLiveGenerated && r.isLiveGenerated && r.date === rep.date)
                    );
                    return [rep, ...withoutReplaced];
                  });
                }}
                onJumpToSymbol={(sym) => {
                  const found = assets.find((a) => a.symbol === sym);
                  if (found) setSelectedAsset(found);
                  else setActiveView('screener');
                }}
              />
            )}

            {activeView === 'risk' && (
              <RiskCalculatorView
                profile={profile}
                assets={assets}
                preset={calcPreset}
                onSaveProfileRisk={(u) => {
                  updateProfile(u);
                  showToast('Trava de risco salva no perfil.');
                }}
                onLogTrade={(t) =>
                  addJournalTrade({
                    ...t,
                    pnlAmount: 0,
                    status: 'ABERTA',
                    openedAt: new Date().toISOString(),
                  })
                }
                onValidateWithConcierge={openConciergeWithContext}
              />
            )}

            {activeView === 'journal' && (
              <JournalView
                profile={profile}
                assets={assets}
                trades={journal}
                onAddTrade={addJournalTrade}
                onUpdateTrade={(id, updates) =>
                  setJournal((prev) =>
                    prev.map((tr) => (tr.id === id ? { ...tr, ...updates } : tr))
                  )
                }
                onDeleteTrade={(id) =>
                  setJournal((prev) => prev.filter((tr) => tr.id !== id))
                }
              />
            )}

            {activeView === 'concierge' && (
              <ConciergeView
                profile={profile}
                settings={settings}
                tickets={tickets}
                chatMessages={chatMessages}
                pendingContext={pendingConciergeContext}
                onClearPendingContext={() => setPendingConciergeContext(null)}
                onAppendChat={(msg) => setChatMessages((prev) => [...prev, msg])}
                onTicketCreated={(t) => setTickets((prev) => [t, ...prev])}
                onTicketUpdated={(t) =>
                  setTickets((prev) => prev.map((x) => (x.id === t.id ? t : x)))
                }
                initialTab={conciergeTab}
              />
            )}

            {activeView === 'settings' && (
              <SettingsView
                profile={profile}
                settings={settings}
                onSaveProfile={(u) => {
                  updateProfile(u);
                  showToast('Perfil atualizado.');
                }}
                onRequestCancelTicket={() => {
                  setConciergeTab('tickets');
                  setActiveView('concierge');
                }}
              />
            )}

            {activeView === 'admin' && (
              <AdminView
                signals={signals}
                tickets={tickets}
                settings={settings}
                onSignalCreated={(s) => setSignals((prev) => [s, ...prev])}
                onSignalUpdated={(s) =>
                  setSignals((prev) => prev.map((x) => (x.id === s.id ? s : x)))
                }
                onSignalDeleted={(id) =>
                  setSignals((prev) => prev.filter((x) => x.id !== id))
                }
                onTicketUpdated={(t) =>
                  setTickets((prev) => prev.map((x) => (x.id === t.id ? t : x)))
                }
                onSettingsUpdated={(s) => setSettings(s)}
              />
            )}
          </main>

          <footer className="px-4 sm:px-6 lg:px-8 py-5 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-zinc-500">
            <p>© 2026 Atlas Club Intelligence. Todos os direitos reservados.</p>
            <p>Ferramenta de análise e inteligência de dados · Investir envolve riscos.</p>
          </footer>
        </div>

        {/* Slide-over Asset Detail Drawer */}
        <AssetDetailDrawer
          asset={selectedAsset}
          isFavorite={selectedAsset ? profile.favoriteSymbols.includes(selectedAsset.symbol) : false}
          onToggleFavorite={toggleFavoriteSymbol}
          onClose={() => setSelectedAsset(null)}
          onOpenCalculator={openCalculatorWithPreset}
          onValidateWithConcierge={openConciergeWithContext}
          onPublishAsSignal={publishAnalysisAsSignal}
        />

        {/* Quick Search Palette */}
        <CommandPalette
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          assets={assets}
          signals={signals}
          onSelectAsset={setSelectedAsset}
          onAssetLookedUp={handleAssetLookedUp}
          onNavigate={setActiveView}
        />

        {/* Optional Onboarding Modal */}
        <OnboardingModal
          open={onboardingOpen}
          initialProfile={profile}
          onComplete={(updates) => {
            updateProfile(updates);
            setOnboardingOpen(false);
            showToast('Seu painel foi personalizado com sucesso.');
          }}
          onClose={() => setOnboardingOpen(false)}
        />

        {/* Subtle toast notification */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-[#17171C] border border-yellow-400/35 text-xs font-medium text-zinc-100 shadow-xl"
          >
            {toast}
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
