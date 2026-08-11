import React, { useState, useEffect } from 'react';
import { Lock, KeyRound, ShieldAlert, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { soundFx } from '../lib/audio';

interface Props {
  isLocked: boolean;
  pinHash: string | null;
  onUnlock: () => void;
  onSetPin: (newPin: string) => void;
  onPanicWipe: () => void;
}

export const SecurityLockModal: React.FC<Props> = ({
  isLocked,
  pinHash,
  onUnlock,
  onSetPin,
  onPanicWipe,
}) => {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [isSettingUp, setIsSettingUp] = useState(!pinHash);
  const [error, setError] = useState('');
  const [showPin, setShowPin] = useState(false);

  useEffect(() => {
    setIsSettingUp(!pinHash);
    setPin('');
    setError('');
  }, [pinHash, isLocked]);

  const handleKeyPress = (num: string) => {
    soundFx.playKeyClick();
    if (pin.length < 6) {
      setPin((prev) => prev + num);
      setError('');
    }
  };

  const handleDelete = () => {
    soundFx.playKeyClick();
    setPin((prev) => prev.slice(0, -1));
    setError('');
  };

  const handleClear = () => {
    soundFx.playKeyClick();
    setPin('');
    setError('');
  };

  const handleUnlock = () => {
    if (!pinHash) return;
    // Simple hashed string comparison or exact match
    const enteredHash = btoa(pin);
    if (enteredHash === pinHash || pin === pinHash) {
      setError('');
      setPin('');
      onUnlock();
    } else {
      setError('PIN Incorrecto. Acceso Denegado.');
      soundFx.playKeyClick();
      setPin('');
    }
  };

  const handleSaveNewPin = () => {
    if (pin.length < 4) {
      setError('El PIN debe tener al menos 4 dígitos.');
      return;
    }
    if (pin !== confirmPin) {
      setError('Los PINs no coinciden.');
      return;
    }
    const hash = btoa(pin);
    onSetPin(hash);
    setIsSettingUp(false);
    onUnlock();
  };

  if (!isLocked && pinHash) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 backdrop-blur-xl p-4 transition-all animate-fade-in">
      <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-emerald-500/30 p-6 shadow-2xl shadow-emerald-950/50 text-slate-100 flex flex-col items-center">
        {/* Shield Header */}
        <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-4 shadow-inner">
          <Lock className="w-8 h-8 text-emerald-400 animate-pulse" />
        </div>

        <h2 className="text-xl font-bold tracking-wide text-center text-slate-100">
          {isSettingUp ? 'Crear PIN de Seguridad' : 'Bóveda Cifrada Bloqueada'}
        </h2>
        <p className="text-xs text-slate-400 text-center mt-1 mb-6">
          {isSettingUp
            ? 'Protege tus claves privadas y mensajes contra acceso local no autorizado.'
            : 'Introduce tu código PIN para descifrar la sesión de dispositivo.'}
        </p>

        {/* PIN Indicators */}
        <div className="flex items-center gap-3 mb-4">
          {[0, 1, 2, 3].map((idx) => {
            const filled = isSettingUp ? pin.length > idx : pin.length > idx;
            return (
              <div
                key={idx}
                className={`w-4 h-4 rounded-full border transition-all duration-200 ${
                  filled
                    ? 'bg-emerald-400 border-emerald-400 scale-110 shadow-lg shadow-emerald-500/50'
                    : 'border-slate-700 bg-slate-800'
                }`}
              />
            );
          })}
        </div>

        {/* Error message */}
        {error && (
          <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 px-3 py-1.5 rounded-lg mb-4 text-center">
            {error}
          </div>
        )}

        {/* Input logic */}
        {isSettingUp ? (
          <div className="w-full space-y-3 mb-6">
            <div>
              <label className="text-[11px] font-medium text-slate-400 mb-1 block">
                Ingresa PIN (4-6 dígitos)
              </label>
              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="****"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-center text-lg font-mono text-emerald-400 tracking-widest focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPin(!showPin)}
                  className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-300"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-400 mb-1 block">
                Confirmar PIN
              </label>
              <input
                type={showPin ? 'text' : 'password'}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="****"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-center text-lg font-mono text-emerald-400 tracking-widest focus:outline-none focus:border-emerald-500"
              />
            </div>

            <button
              onClick={handleSaveNewPin}
              className="w-full mt-2 bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-semibold py-2.5 rounded-xl transition-all shadow-lg shadow-emerald-900/40 flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              Guardar y Bloquear Bóveda
            </button>
          </div>
        ) : (
          /* Keypad for Unlock */
          <div className="w-full max-w-[240px] grid grid-cols-3 gap-2.5 mb-6">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
              <button
                key={num}
                onClick={() => handleKeyPress(num)}
                className="h-12 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 active:scale-95 border border-slate-700/50 text-lg font-semibold text-slate-100 transition-all flex items-center justify-center"
              >
                {num}
              </button>
            ))}
            <button
              onClick={handleClear}
              className="h-12 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-400 active:scale-95 transition-all flex items-center justify-center"
            >
              Borrar
            </button>
            <button
              onClick={() => handleKeyPress('0')}
              className="h-12 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 active:scale-95 border border-slate-700/50 text-lg font-semibold text-slate-100 transition-all flex items-center justify-center"
            >
              0
            </button>
            <button
              onClick={handleDelete}
              className="h-12 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-rose-400 active:scale-95 transition-all flex items-center justify-center"
            >
              ⌫
            </button>
          </div>
        )}

        {!isSettingUp && (
          <button
            onClick={handleUnlock}
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold py-2.5 rounded-xl transition-all shadow-lg shadow-emerald-950/50 flex items-center justify-center gap-2 mb-3"
          >
            <KeyRound className="w-4 h-4" />
            Descifrar Bóveda
          </button>
        )}

        {/* Panic Wipe Link */}
        <button
          onClick={onPanicWipe}
          className="text-xs text-rose-400/80 hover:text-rose-300 flex items-center gap-1 mt-2 underline decoration-rose-500/30 hover:decoration-rose-400 transition-all"
        >
          <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
          Purga de Emergencia (Borrar Claves y Datos)
        </button>
      </div>
    </div>
  );
};
