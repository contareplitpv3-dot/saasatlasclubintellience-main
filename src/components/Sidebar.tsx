import React from 'react';
import {
  Activity,
  BookOpen,
  Calculator,
  FileText,
  HeadphonesIcon,
  LayoutDashboard,
  Radar,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import type { AppView, UserProfile } from '../types';
import { calcTrialDay } from '../utils/format';
import { AtlasLogo } from './AtlasLogo';

type SidebarProps = {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  profile: UserProfile;
  openTicketsCount: number;
  activeSignalsCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
};

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Raio-X Global', icon: LayoutDashboard },
  { id: 'signals', label: 'Sinais Filtrados', icon: Activity },
  { id: 'screener', label: 'Rastreador', icon: Radar },
  { id: 'reports', label: 'Relatórios Diários', icon: FileText },
  { id: 'risk', label: 'Trava de Risco', icon: Calculator },
  { id: 'journal', label: 'Meu Diário', icon: BookOpen },
  { id: 'concierge', label: 'Concierge & Suporte', icon: HeadphonesIcon },
];

export function Sidebar({
  activeView,
  onSelectView,
  profile,
  openTicketsCount,
  activeSignalsCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { day, daysLeft } = calcTrialDay(profile.trialStartedAt);

  const handleNav = (view: AppView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0A0A0B] border-r border-white/[0.07]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.06] shrink-0">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          aria-label="Atlas Club Intelligence — Início"
          className="inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 rounded"
        >
          <AtlasLogo size="sm" />
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu"
          className="lg:hidden p-2 text-zinc-400 hover:text-zinc-100 rounded-lg cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-1" aria-label="Navegação principal">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          const count =
            item.id === 'signals'
              ? activeSignalsCount
              : item.id === 'concierge'
              ? openTicketsCount
              : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 ${
                active
                  ? 'bg-yellow-400/12 text-yellow-300'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-yellow-400' : 'text-zinc-500'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {count > 0 && (
                <span className="font-mono text-xs tabular-nums text-zinc-500">
                  {count}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-4 mt-4 border-t border-white/[0.06] space-y-1">
          <button
            type="button"
            onClick={() => handleNav('settings')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeView === 'settings'
                ? 'bg-yellow-400/12 text-yellow-300'
                : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
            }`}
          >
            <Settings className={`w-4 h-4 shrink-0 ${activeView === 'settings' ? 'text-yellow-400' : 'text-zinc-500'}`} />
            <span>Configurações</span>
          </button>
          <button
            type="button"
            onClick={() => handleNav('admin')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeView === 'admin'
                ? 'bg-yellow-400/12 text-yellow-300'
                : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
            }`}
          >
            <Shield className={`w-4 h-4 shrink-0 ${activeView === 'admin' ? 'text-yellow-400' : 'text-zinc-500'}`} />
            <span>Painel da Mesa</span>
          </button>
        </div>
      </nav>

      <div className="p-4 border-t border-white/[0.06] space-y-4 shrink-0">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-400">Teste grátis</span>
            <span className="font-mono tabular-nums text-yellow-400">
              Dia {day}/7
            </span>
          </div>
          <div className="h-1 w-full bg-white/[0.08] rounded-full overflow-hidden">
            <div
              className="h-full bg-yellow-400 transition-all duration-300"
              style={{ width: `${Math.min(100, (day / 7) * 100)}%` }}
            />
          </div>
          <p className="text-[11px] text-zinc-500 leading-snug">
            {daysLeft > 0
              ? `${daysLeft} ${daysLeft === 1 ? 'dia restante' : 'dias restantes'} sem cobrança.`
              : 'Período de teste concluído.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleNav('settings')}
          className="w-full flex items-center gap-3 text-left group cursor-pointer rounded-lg p-1.5 -m-1.5 hover:bg-white/[0.04] transition-colors"
        >
          <img
            src="/src/assets/images/atlas_member_avatar_1797879161609.jpg"
            alt={profile.name}
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-full object-cover border border-white/10 shrink-0 bg-zinc-900"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-zinc-100 truncate group-hover:text-yellow-300 transition-colors">
              {profile.name}
            </p>
            <p className="text-[11px] text-zinc-500 truncate">
              {profile.experienceLevel} · Risco {profile.riskPerTradePct}%
            </p>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-60 xl:w-64 shrink-0 h-screen sticky top-0 z-30">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-68 max-w-[82vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
