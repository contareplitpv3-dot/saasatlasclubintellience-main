import { useState } from 'react';
import { ArrowUpRight, Check } from 'lucide-react';
import type { AssetClass, UserProfile, WorkspaceSettings } from '../types';
import { calcTrialDay } from '../utils/format';

type SettingsViewProps = {
  profile: UserProfile;
  settings: WorkspaceSettings;
  onSaveProfile: (updates: Partial<UserProfile>) => void;
  onRequestCancelTicket: () => void;
};

const ALL_MARKETS: AssetClass[] = [
  'Criptomoedas',
  'Forex & Moedas',
  'Ouro & Commodities',
  'Ações EUA',
  'Índices Globais',
  'ETFs',
];

export function SettingsView({
  profile,
  settings,
  onSaveProfile,
  onRequestCancelTicket,
}: SettingsViewProps) {
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  const [bankroll, setBankroll] = useState(String(profile.bankroll));
  const [currency, setCurrency] = useState<'USD' | 'BRL'>(profile.currency);
  const [riskPct, setRiskPct] = useState(String(profile.riskPerTradePct));
  const [experienceLevel, setExperienceLevel] = useState(profile.experienceLevel);
  const [favoriteMarkets, setFavoriteMarkets] = useState<AssetClass[]>(profile.favoriteMarkets);
  const [saved, setSaved] = useState(false);

  const { day, daysLeft } = calcTrialDay(profile.trialStartedAt);

  const toggleMarket = (m: AssetClass) => {
    setFavoriteMarkets((prev) =>
      prev.includes(m) ? (prev.length > 1 ? prev.filter((x) => x !== m) : prev) : [...prev, m]
    );
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile({
      name: name.trim() || 'Membro Atlas Club',
      email: email.trim(),
      bankroll: Math.max(100, Number(bankroll) || 10000),
      currency,
      riskPerTradePct: Math.max(0.1, Math.min(10, Number(riskPct) || 1)),
      experienceLevel,
      favoriteMarkets,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSave}
        className="lg:col-span-7 bg-[#111114] border border-white/[0.07] rounded-xl p-6 space-y-5"
      >
        <div>
          <h2 className="text-base font-semibold text-zinc-100">Perfil & Trava de Risco Padrão</h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Estes parâmetros alimentam automaticamente o Raio-X Global, a Calculadora e o Concierge IA.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Nome completo</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-yellow-400"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">E-mail</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-yellow-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Banca total</label>
            <input
              type="number"
              min={100}
              value={bankroll}
              onChange={(e) => setBankroll(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 font-mono tabular-nums text-sm text-zinc-100 focus:outline-none focus:border-yellow-400"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Moeda</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as 'USD' | 'BRL')}
              className="w-full px-3 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-yellow-400"
            >
              <option value="USD">USD (US$)</option>
              <option value="BRL">BRL (R$)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Risco por ordem (%)</label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              max="10"
              value={riskPct}
              onChange={(e) => setRiskPct(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 font-mono tabular-nums text-sm text-zinc-100 focus:outline-none focus:border-yellow-400"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1.5">Experiência</label>
          <div className="grid grid-cols-3 gap-2">
            {(['Iniciante', 'Intermediário', 'Avançado'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setExperienceLevel(lvl)}
                className={`py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  experienceLevel === lvl
                    ? 'bg-yellow-400/15 border-yellow-400 text-yellow-300'
                    : 'bg-[#0A0A0B] border-white/10 text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1.5">Mercados prioritários</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ALL_MARKETS.map((m) => {
              const active = favoriteMarkets.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMarket(m)}
                  className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                    active
                      ? 'bg-yellow-400/12 border-yellow-400/60 text-yellow-200'
                      : 'bg-[#0A0A0B] border-white/10 text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <span className="truncate">{m}</span>
                  {active && <Check className="w-3.5 h-3.5 text-yellow-400 shrink-0 ml-1" />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-white/[0.07]">
          <span className="text-xs text-emerald-400 font-medium">
            {saved ? 'Alterações salvas com sucesso.' : ''}
          </span>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 cursor-pointer"
          >
            Salvar alterações
          </button>
        </div>
      </form>

      {/* Subscription & Guarantee */}
      <aside className="lg:col-span-5 bg-[#111114] border border-white/[0.07] rounded-xl p-6 space-y-5">
        <div className="space-y-1">
          <p className="text-xs text-yellow-400 font-medium">Assinatura Atlas Club Intelligence</p>
          <h3 className="text-lg font-semibold text-zinc-100">
            Teste Grátis de 7 Dias · Dia {day}/7
          </h3>
          <p className="text-xs text-zinc-400 leading-relaxed">
            {daysLeft > 0
              ? `Você ainda tem ${daysLeft} ${daysLeft === 1 ? 'dia' : 'dias'} de acesso completo sem nenhuma cobrança.`
              : 'Seu período de avaliação de 7 dias foi concluído.'}
          </p>
        </div>

        <div className="p-4 rounded-lg bg-[#0C0C0F] border border-white/[0.06] space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-zinc-400">Plano anual promocional</span>
            <span className="font-mono text-zinc-100">R$ 497/ano</span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-400">Valor padrão</span>
            <span className="font-mono text-zinc-500 line-through">R$ 997/ano</span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-400">Pagamento</span>
            <span className="text-zinc-300">Até 12x cartão ou Pix (Hotmart)</span>
          </div>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-white/[0.07]">
          <a
            href={settings.hotmartManageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.06] border border-white/10 text-xs font-medium text-zinc-100 hover:bg-white/[0.1] transition-colors"
          >
            <span>Gerenciar assinatura na Hotmart</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>

          <button
            type="button"
            onClick={onRequestCancelTicket}
            className="w-full py-2 text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            Preciso de ajuda ou solicitar cancelamento sem burocracia
          </button>
        </div>

        <p className="text-[11px] text-zinc-500 leading-relaxed pt-2 border-t border-white/[0.06]">
          Aviso legal: investir envolve riscos. O Atlas Club Intelligence fornece consolidação de dados e ferramentas de apoio à decisão, não configurando consultoria financeira registrada.
        </p>
      </aside>
    </div>
  );
}
