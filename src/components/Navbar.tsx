import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Timer,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  Flame,
  ShieldAlert,
  Users,
  KeyRound,
  Download,
} from 'lucide-react';
import { BurnTimerOption } from '../types';

interface Props {
  peerConnected: boolean;
  peerDeviceName?: string;
  isVerified: boolean;
  onOpenSafetyNumber: () => void;
  burnTimer: BurnTimerOption;
  onChangeBurnTimer: (timer: BurnTimerOption) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  stealthBlur: boolean;
  onToggleStealth: () => void;
  onOpenPairing: () => void;
  onLockVault: () => void;
  onPanicWipe: () => void;
}

export const Navbar: React.FC<Props> = ({
  peerConnected,
  peerDeviceName,
  isVerified,
  onOpenSafetyNumber,
  burnTimer,
  onChangeBurnTimer,
  soundEnabled,
  onToggleSound,
  stealthBlur,
  onToggleStealth,
  onOpenPairing,
  onLockVault,
  onPanicWipe,
}) => {
  const [installPrompt, setInstallPrompt] = useState<any>(null);

  useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPWA = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  return (
    <header className="bg-slate-900/90 border-b border-slate-800 backdrop-blur-md sticky top-0 z-40 px-4 py-3">
      <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
        {/* Left: Branding & Peer Status */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shadow-inner">
            <Lock className="w-5 h-5 text-emerald-400" />
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-extrabold tracking-tight text-slate-100 font-sans">
                CipherPair <span className="text-emerald-400 text-xs font-mono font-bold">E2EE PWA</span>
              </h1>
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                Signal Curve P-256
              </span>
            </div>

            {/* Peer presence indicator */}
            <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  peerConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span className="font-medium text-[11px]">
                {peerConnected
                  ? `Conectado con ${peerDeviceName || 'Susodicho'}`
                  : 'Esperando al susodicho...'}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Security & Action Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* PWA Install Button */}
          {installPrompt && (
            <button
              onClick={handleInstallPWA}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-300 text-xs font-bold transition-all flex items-center gap-1.5 animate-bounce"
              title="Instalar CipherPair como App Nativa PWA"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span className="hidden sm:inline">Instalar App</span>
            </button>
          )}

          {/* Safety Number Button */}
          <button
            onClick={onOpenSafetyNumber}
            className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-all flex items-center gap-1.5 ${
              isVerified
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}
            title="Ver Número de Seguridad y Huellas Criptográficas"
          >
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span className="hidden md:inline">{isVerified ? 'Huella Confirmada' : 'Verificar Huella'}</span>
          </button>

          {/* Pairing / Dispositivo Switcher */}
          <button
            onClick={onOpenPairing}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs flex items-center gap-1 transition-all"
            title="Ajustes de Vinculación Dual"
          >
            <Users className="w-4 h-4 text-emerald-400" />
            <span className="hidden lg:inline font-medium">Vinculación</span>
          </button>

          {/* Anti-Peek Stealth Toggle */}
          <button
            onClick={onToggleStealth}
            className={`p-2 rounded-xl border transition-all ${
              stealthBlur
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
            title={stealthBlur ? 'Modo Anti-Miradas ACTIVO (Click para desactivar)' : 'Activar Modo Anti-Miradas'}
          >
            {stealthBlur ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>

          {/* Sound FX Toggle */}
          <button
            onClick={onToggleSound}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 transition-all"
            title={soundEnabled ? 'Sonidos de Seguridad Activados' : 'Sonidos Silenciados'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
          </button>

          {/* PIN Lock Vault */}
          <button
            onClick={onLockVault}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 transition-all"
            title="Bloquear Bóveda Local con PIN"
          >
            <KeyRound className="w-4 h-4 text-amber-400" />
          </button>

          {/* Panic Wipe Button */}
          <button
            onClick={onPanicWipe}
            className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 transition-all"
            title="Purga de Pánico (Destrucción Instantánea de Mensajes y Claves)"
          >
            <ShieldAlert className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};

