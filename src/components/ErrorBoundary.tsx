import React from 'react';
import { AtlasLogo } from './AtlasLogo';

type State = {
  hasError: boolean;
  message: string;
};

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Erro inesperado ao renderizar a interface.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('[AtlasClub ErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0A0B] text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#111114] border border-white/10 rounded-xl p-8 text-center space-y-4">
            <div className="flex justify-center">
              <AtlasLogo size="md" />
            </div>
            <p className="text-sm text-zinc-300">
              Ocorreu uma interrupção temporária nesta tela. Seus dados continuam salvos com segurança.
            </p>
            <p className="text-xs font-mono text-zinc-500 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-yellow-400 text-[#0A0A0B] text-sm font-semibold hover:bg-yellow-300 transition-colors cursor-pointer"
            >
              Recarregar Plataforma
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
