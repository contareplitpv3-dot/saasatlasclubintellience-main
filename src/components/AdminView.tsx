import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type {
  AssetClass,
  SignalDirection,
  SignalStatus,
  SupportTicket,
  TicketStatus,
  TradeSignal,
  WorkspaceSettings,
} from '../types';
import { formatRelativeTime } from '../utils/format';

type AdminViewProps = {
  signals: TradeSignal[];
  tickets: SupportTicket[];
  settings: WorkspaceSettings;
  onSignalCreated: (signal: TradeSignal) => void;
  onSignalUpdated: (signal: TradeSignal) => void;
  onSignalDeleted: (id: string) => void;
  onTicketUpdated: (ticket: SupportTicket) => void;
  onSettingsUpdated: (settings: WorkspaceSettings) => void;
};

export function AdminView({
  signals,
  tickets,
  settings,
  onSignalCreated,
  onSignalUpdated,
  onSignalDeleted,
  onTicketUpdated,
  onSettingsUpdated,
}: AdminViewProps) {
  const [tab, setTab] = useState<'tickets' | 'signals' | 'config'>('tickets');

  // New signal form
  const [symbol, setSymbol] = useState('GBP/USD');
  const [displayName, setDisplayName] = useState('Libra / Dólar');
  const [assetClass, setAssetClass] = useState<AssetClass>('Forex & Moedas');
  const [direction, setDirection] = useState<SignalDirection>('COMPRA');
  const [timeframe, setTimeframe] = useState('H4 / Swing');
  const [entryPrice, setEntryPrice] = useState('1.2610');
  const [stopLoss, setStopLoss] = useState('1.2545');
  const [tp1, setTp1] = useState('1.2705');
  const [tp2, setTp2] = useState('1.2780');
  const [consensusPct, setConsensusPct] = useState('84');
  const [thesis, setThesis] = useState('');
  const [notice, setNotice] = useState('');

  // Reply state
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});

  // Settings form
  const [cfg, setCfg] = useState<WorkspaceSettings>(settings);

  useEffect(() => {
    setCfg(settings);
  }, [settings]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const handlePublishSignal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/signals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          displayName,
          assetClass,
          direction,
          timeframe,
          entryPrice: Number(entryPrice),
          stopLoss: Number(stopLoss),
          tp1: Number(tp1),
          tp2: Number(tp2),
          consensusPct: Number(consensusPct),
          thesis: thesis.trim() || undefined,
          author: 'Mesa Atlas Club',
          origin: 'MESA',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erro ao publicar sinal.');
      onSignalCreated(data as TradeSignal);
      setThesis('');
      flash('Sinal publicado e visível imediatamente para todos os clientes.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Falha ao publicar.');
    }
  };

  const handleSignalStatus = async (id: string, status: SignalStatus) => {
    const res = await fetch(`/api/signals/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) onSignalUpdated((await res.json()) as TradeSignal);
  };

  const handleDeleteSignal = async (id: string) => {
    const res = await fetch(`/api/signals/${id}`, { method: 'DELETE' });
    if (res.ok) onSignalDeleted(id);
  };

  const handleReplyTicket = async (ticketId: string) => {
    const text = (replyMap[ticketId] || '').trim();
    if (!text) return;
    const res = await fetch(`/api/tickets/${ticketId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: 'CONCIERGE',
        senderName: 'João Diretor · Concierge',
        content: text,
        nextStatus: 'RESPONDIDO',
      }),
    });
    if (res.ok) {
      onTicketUpdated((await res.json()) as SupportTicket);
      setReplyMap((prev) => ({ ...prev, [ticketId]: '' }));
      flash('Resposta enviada ao cliente.');
    }
  };

  const handleTicketStatus = async (ticketId: string, status: TicketStatus) => {
    const res = await fetch(`/api/tickets/${ticketId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) onTicketUpdated((await res.json()) as SupportTicket);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cfg),
    });
    if (res.ok) {
      onSettingsUpdated((await res.json()) as WorkspaceSettings);
      flash('Configurações globais atualizadas.');
    }
  };

  const openTickets = tickets.filter((t) => t.status === 'ABERTO' || t.status === 'EM_ANALISE').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">Painel da Mesa Operacional</h2>
          <p className="text-xs text-zinc-500">
            Mesa Atlas ({settings.supportEmail}) · {openTickets} em aberto · publique sinais oficiais e configure links de atendimento.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111114] border border-white/[0.07]">
          {[
            { id: 'tickets' as const, label: `Chamados (${openTickets})` },
            { id: 'signals' as const, label: `Publicar Sinais (${signals.length})` },
            { id: 'config' as const, label: 'Links & Avisos' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                tab === item.id
                  ? 'bg-yellow-400 text-[#0A0A0B]'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <p className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-4 py-2.5">
          {notice}
        </p>
      )}

      {/* TICKETS TAB */}
      {tab === 'tickets' && (
        <div className="space-y-4">
          {tickets.map((t) => (
            <div key={t.id} className="bg-[#111114] border border-white/[0.07] rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-zinc-500">
                    {t.clientName} {t.clientEmail ? `(${t.clientEmail})` : ''} · {t.category} · {formatRelativeTime(t.updatedAt)}
                  </p>
                  <h3 className="text-sm font-semibold text-zinc-100 mt-0.5">{t.subject}</h3>
                </div>
                <select
                  value={t.status}
                  onChange={(e) => handleTicketStatus(t.id, e.target.value as TicketStatus)}
                  className="px-3 py-1.5 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-200"
                >
                  <option value="ABERTO">Aberto</option>
                  <option value="EM_ANALISE">Em análise</option>
                  <option value="RESPONDIDO">Respondido</option>
                  <option value="RESOLVIDO">Resolvido</option>
                </select>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {t.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-lg text-xs ${
                      m.sender === 'CONCIERGE'
                        ? 'bg-yellow-400/10 border border-yellow-400/20 text-zinc-200'
                        : 'bg-[#0C0C0F] border border-white/[0.06] text-zinc-300'
                    }`}
                  >
                    <p className="text-[11px] font-medium text-zinc-400 mb-1">{m.senderName}</p>
                    <p className="whitespace-pre-wrap">{m.content}</p>
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  value={replyMap[t.id] || ''}
                  onChange={(e) => setReplyMap((prev) => ({ ...prev, [t.id]: e.target.value }))}
                  placeholder="Responder como Concierge..."
                  className="flex-1 px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  onClick={() => handleReplyTicket(t.id)}
                  className="px-4 py-2 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 cursor-pointer"
                >
                  Responder
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SIGNALS TAB */}
      {tab === 'signals' && (
        <div className="space-y-6">
          <form
            onSubmit={handlePublishSignal}
            className="bg-[#111114] border border-white/[0.07] rounded-xl p-6 space-y-4"
          >
            <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Plus className="w-4 h-4 text-yellow-400" />
              Publicar novo sinal oficial da mesa
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Ticker</label>
                <input value={symbol} onChange={(e) => setSymbol(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100" />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Nome</label>
                <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100" />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Classe</label>
                <select value={assetClass} onChange={(e) => setAssetClass(e.target.value as AssetClass)} className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100">
                  <option value="Criptomoedas">Criptomoedas</option>
                  <option value="Forex & Moedas">Forex & Moedas</option>
                  <option value="Ouro & Commodities">Ouro & Commodities</option>
                  <option value="Ações EUA">Ações EUA</option>
                  <option value="Índices Globais">Índices Globais</option>
                  <option value="ETFs">ETFs</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Direção</label>
                <select value={direction} onChange={(e) => setDirection(e.target.value as SignalDirection)} className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100">
                  <option value="COMPRA">Compra</option>
                  <option value="VENDA">Venda</option>
                  <option value="NEUTRO">Neutro</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Entrada</label>
                <input type="number" step="any" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs font-mono text-zinc-100" />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Stop Loss</label>
                <input type="number" step="any" value={stopLoss} onChange={(e) => setStopLoss(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs font-mono text-zinc-100" />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Alvo 1</label>
                <input type="number" step="any" value={tp1} onChange={(e) => setTp1(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs font-mono text-zinc-100" />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Alvo 2</label>
                <input type="number" step="any" value={tp2} onChange={(e) => setTp2(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs font-mono text-zinc-100" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Timeframe</label>
                <input value={timeframe} onChange={(e) => setTimeframe(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100" />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Consenso (%)</label>
                <input type="number" min={50} max={99} value={consensusPct} onChange={(e) => setConsensusPct(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs font-mono text-zinc-100" />
              </div>
              <div className="flex items-end">
                <button type="submit" className="w-full py-2 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 cursor-pointer">
                  Publicar sinal agora
                </button>
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Tese institucional</label>
              <textarea rows={2} value={thesis} onChange={(e) => setThesis(e.target.value)} placeholder="Explique objetivamente a convergência de dados e o ponto técnico..." className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100" />
            </div>
          </form>

          <div className="bg-[#111114] border border-white/[0.07] rounded-xl divide-y divide-white/[0.05] overflow-hidden">
            {signals.map((sig) => (
              <div key={sig.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-semibold text-zinc-100">{sig.symbol}</span>
                  <span className="ml-2 text-zinc-500">
                    {sig.direction} · Entrada {sig.entryPrice} · Consenso {sig.consensusPct}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={sig.status}
                    onChange={(e) => handleSignalStatus(sig.id, e.target.value as SignalStatus)}
                    className="px-2.5 py-1 rounded bg-[#0A0A0B] border border-white/10 text-xs text-zinc-200"
                  >
                    <option value="ATIVO">Ativo</option>
                    <option value="AGUARDANDO">Aguardando</option>
                    <option value="ALVO_ATINGIDO">Alvo atingido</option>
                    <option value="STOP_ACIONADO">Stop acionado</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleDeleteSignal(sig.id)}
                    aria-label="Excluir sinal"
                    className="p-1.5 text-zinc-500 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CONFIG TAB */}
      {tab === 'config' && (
        <form onSubmit={handleSaveSettings} className="bg-[#111114] border border-white/[0.07] rounded-xl p-6 space-y-4 max-w-2xl">
          <h3 className="text-sm font-semibold text-zinc-100">Links de Comunidade, Suporte e Aviso Global</h3>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Link da Comunidade Privada (WhatsApp)</label>
            <input value={cfg.whatsappCommunityUrl} onChange={(e) => setCfg({ ...cfg, whatsappCommunityUrl: e.target.value })} className="w-full px-3.5 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100" />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Link direto WhatsApp do Concierge</label>
            <input value={cfg.conciergeWhatsappUrl} onChange={(e) => setCfg({ ...cfg, conciergeWhatsappUrl: e.target.value })} className="w-full px-3.5 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100" />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Link de gestão / cancelamento Hotmart</label>
            <input value={cfg.hotmartManageUrl} onChange={(e) => setCfg({ ...cfg, hotmartManageUrl: e.target.value })} className="w-full px-3.5 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100" />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">E-mail de suporte</label>
            <input value={cfg.supportEmail} onChange={(e) => setCfg({ ...cfg, supportEmail: e.target.value })} className="w-full px-3.5 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100" />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Aviso no topo do Raio-X Global</label>
            <textarea rows={2} value={cfg.announcementText} onChange={(e) => setCfg({ ...cfg, announcementText: e.target.value })} className="w-full px-3.5 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100" />
          </div>
          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.announcementActive}
              onChange={(e) => setCfg({ ...cfg, announcementActive: e.target.checked })}
            />
            Exibir aviso no painel dos clientes
          </label>
          <div className="pt-2">
            <button type="submit" className="px-5 py-2.5 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 cursor-pointer">
              Salvar configurações
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
