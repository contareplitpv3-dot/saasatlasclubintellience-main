import { Menu, Search } from 'lucide-react';
import type { AppView } from '../types';

type TopBarProps = {
  activeView: AppView;
  onOpenMobileMenu: () => void;
  onOpenCommand: () => void;
  lastUpdatedIso: string;
  liveCount: number;
  totalAssets: number;
  primaryActionLabel: string;
  onPrimaryAction: () => void;
};

const VIEW_LABELS: Record<AppView, string> = {
  dashboard: 'Raio-X Global',
  signals: 'Sinais Filtrados',
  screener: 'Rastreador de Oportunidades',
  reports: 'Relatórios Diários de Liquidez',
  risk: 'Calculadora de Trava de Risco',
  journal: 'Meu Diário de Operações',
  concierge: 'Concierge & Suporte',
  settings: 'Configurações da Conta',
  admin: 'Painel da Mesa',
};

export function TopBar({
  activeView,
  onOpenMobileMenu,
  onOpenCommand,
  lastUpdatedIso,
  liveCount,
  totalAssets,
  primaryActionLabel,
  onPrimaryAction,
}: TopBarProps) {
  const formattedTime = lastUpdatedIso
    ? new Date(lastUpdatedIso).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '—';

  return (
    <header className="sticky top-0 z-20 h-16 bg-[#0A0A0B]/90 backdrop-blur-md border-b border-white/[0.07] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Abrir menu"
          className="lg:hidden p-2 -ml-2 text-zinc-300 hover:text-white rounded-lg cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-sm sm:text-base font-semibold text-zinc-100 truncate">
            {VIEW_LABELS[activeView]}
          </h1>
          <p className="hidden sm:block text-xs text-zinc-500 font-mono tabular-nums truncate">
            {liveCount > 0 ? `${liveCount}/${totalAssets} ao vivo` : 'Sincronizando feeds'} · Tempo real {formattedTime}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={onOpenCommand}
          className="hidden md:flex items-center gap-2 px-3 py-2 rounded-lg bg-[#141418] border border-white/[0.08] text-xs text-zinc-400 hover:text-zinc-100 hover:border-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span>Buscar ativo ou módulo</span>
          <span className="font-mono text-[10px] text-zinc-500 pl-2">Ctrl+K</span>
        </button>

        <button
          type="button"
          onClick={onOpenCommand}
          aria-label="Buscar ativo"
          className="md:hidden p-2 rounded-lg border border-white/[0.08] text-zinc-300 hover:text-white cursor-pointer"
        >
          <Search className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onPrimaryAction}
          className="px-3.5 sm:px-4 py-2 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0A0B]"
        >
          {primaryActionLabel}
        </button>
      </div>
    </header>
  );
}
