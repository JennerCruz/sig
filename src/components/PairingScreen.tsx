import React, { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ShieldCheck, Copy, Check, QrCode, Smartphone, RefreshCw, Key, ArrowRight, Lock, Clock, CheckCircle2, AlertCircle } from 'lucide-react';
import { generatePairingKey, hashPairingKey } from '../lib/crypto';
import { getAppUrl, getApiUrl } from '../lib/config';
import { PeerDevice } from '../types';

interface Props {
  myDeviceId: string;
  myDeviceName: string;
  publicKeyBase64: string;
  onPairingComplete: (data: { roomId: string; sessionTicket: string; peerDevice?: PeerDevice }) => void;
  peerConnected: boolean;
  peerDeviceName?: string;
  onSimulatePeer?: () => void;
  onClose?: () => void;
}

export const PairingScreen: React.FC<Props> = ({
  myDeviceId,
  myDeviceName,
  publicKeyBase64,
  onPairingComplete,
  peerConnected,
  peerDeviceName,
  onClose,
}) => {
  // Tab Mode: 'create' (User A) or 'join' (User B)
  const [activeTab, setActiveTab] = useState<'create' | 'join'>('create');

  // Creator State (User A)
  const [pairingKey, setPairingKey] = useState<string>('');
  const [pairingId, setPairingId] = useState<string>('');
  const [createdRoomId, setCreatedRoomId] = useState<string>('');
  const [creatorSessionTicket, setCreatorSessionTicket] = useState<string>('');
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [isWaitingForPeer, setIsWaitingForPeer] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Joiner State (User B)
  const [inputKey, setInputKey] = useState<string>('');
  const [inputDeviceName, setInputDeviceName] = useState<string>(myDeviceName || 'Dispositivo B');
  const [isConsuming, setIsConsuming] = useState<boolean>(false);
  const [consumeError, setConsumeError] = useState<string | null>(null);

  // Check URL fragment for auto-filling token
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const hashParams = new URLSearchParams(window.location.hash.substring(1));
      const token = hashParams.get('token');
      const pId = hashParams.get('pairId');
      if (token) {
        setInputKey(token);
        if (pId) setPairingId(pId);
        setActiveTab('join');
      }
    }
  }, []);

  // Generate a new Pairing Session (User A)
  const handleGeneratePairingKey = async () => {
    try {
      setIsCreating(true);
      setConsumeError(null);

      const plainKey = generatePairingKey();
      const hashedKey = await hashPairingKey(plainKey);

      const res = await fetch(`${getApiUrl()}/api/pairing/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hashedKey,
          creatorDeviceId: myDeviceId,
          creatorDeviceName: myDeviceName,
          creatorPublicKeyBase64: publicKeyBase64,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Error al generar la clave de vinculación.');
      }

      setPairingKey(plainKey);
      setPairingId(data.pairingId);
      setCreatedRoomId(data.roomId);
      setCreatorSessionTicket(data.creatorSessionTicket);
      setIsWaitingForPeer(true);
    } catch (err: any) {
      setConsumeError(err.message || 'Error de red al comunicarse con el servidor.');
    } finally {
      setIsCreating(false);
    }
  };

  // Poll pairing status if User A is waiting for User B
  useEffect(() => {
    let interval: any;
    if (isWaitingForPeer && pairingId) {
      interval = setInterval(async () => {
        try {
          const res = await fetch(`${getApiUrl()}/api/pairing/check/${pairingId}`);
          if (res.ok) {
            const data = await res.json();
            if (data.paired && data.roomId) {
              clearInterval(interval);
              setIsWaitingForPeer(false);
              onPairingComplete({
                roomId: data.roomId,
                sessionTicket: data.creatorSessionTicket || creatorSessionTicket,
                peerDevice: data.peerDevice,
              });
            }
          }
        } catch (e) {
          console.error('Polling pairing status error:', e);
        }
      }, 2500);
    }
    return () => clearInterval(interval);
  }, [isWaitingForPeer, pairingId, creatorSessionTicket, onPairingComplete]);

  // Generate full secure Share URL using fragment hash (#token=...)
  const shareUrl = pairingKey
    ? `${getAppUrl()}/#token=${encodeURIComponent(pairingKey)}&pairId=${encodeURIComponent(pairingId)}`
    : '';

  const handleCopyKey = () => {
    navigator.clipboard.writeText(pairingKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  // Consume Pairing Key (User B)
  const handleConsumeKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputKey.trim()) {
      setConsumeError('Por favor introduce la clave de vinculación.');
      return;
    }

    try {
      setIsConsuming(true);
      setConsumeError(null);

      const hashedKey = await hashPairingKey(inputKey.trim());

      const res = await fetch(`${getApiUrl()}/api/pairing/consume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hashedKey,
          pairingId: pairingId || undefined,
          consumerDeviceId: myDeviceId,
          consumerDeviceName: inputDeviceName.trim() || 'Dispositivo B',
          consumerPublicKeyBase64: publicKeyBase64,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'La clave de vinculación es inválida, expiró o ya fue utilizada.');
      }

      // Success: Clear hash from URL for privacy
      if (typeof window !== 'undefined' && window.history) {
        window.history.replaceState(null, '', window.location.pathname);
      }

      onPairingComplete({
        roomId: data.roomId,
        sessionTicket: data.consumerSessionTicket,
        peerDevice: data.peerDevice,
      });
    } catch (err: any) {
      setConsumeError(err.message || 'Error de conexión con el servidor.');
    } finally {
      setIsConsuming(false);
    }
  };

  // Auto-generate key on initial mount if User A hasn't generated one yet
  useEffect(() => {
    if (activeTab === 'create' && !pairingKey && !isCreating) {
      handleGeneratePairingKey();
    }
  }, [activeTab]);

  return (
    <div className="w-full max-w-2xl mx-auto bg-slate-900/95 border border-slate-800 rounded-3xl p-6 md:p-8 shadow-2xl backdrop-blur-xl text-slate-100 my-4 animate-fade-in">
      {/* Top Header */}
      <div className="flex items-center justify-between mb-6 border-b border-slate-800/80 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-100 flex items-center gap-2">
              Vinculación Segura E2EE
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                Single-Use Token
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              Intercambio de claves pública ECDH con autenticación de clave de un solo uso.
            </p>
          </div>
        </div>

        {peerConnected && (
          <div className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 rounded-full text-xs text-emerald-400 font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Conectado con: {peerDeviceName || 'Susodicho'}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex bg-slate-950 p-1 rounded-2xl border border-slate-800 mb-6">
        <button
          onClick={() => setActiveTab('create')}
          className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
            activeTab === 'create'
              ? 'bg-slate-800 text-emerald-400 shadow-md border border-slate-700'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Key className="w-4 h-4" /> 1. Generar Clave de Vinculación (Usuario A)
        </button>
        <button
          onClick={() => setActiveTab('join')}
          className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
            activeTab === 'join'
              ? 'bg-slate-800 text-emerald-400 shadow-md border border-slate-700'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Smartphone className="w-4 h-4" /> 2. Introducir Clave / Escanear (Usuario B)
        </button>
      </div>

      {/* Tab Content 1: Create Pairing Session */}
      {activeTab === 'create' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            {/* Left: QR Code */}
            <div className="flex flex-col items-center justify-center bg-slate-950/80 border border-slate-800 rounded-2xl p-6 text-center">
              {shareUrl ? (
                <div className="bg-white p-3.5 rounded-2xl shadow-xl mb-4 border border-slate-200">
                  <QRCodeSVG value={shareUrl} size={150} level="H" includeMargin={false} />
                </div>
              ) : (
                <div className="w-[150px] h-[150px] bg-slate-900 rounded-2xl flex items-center justify-center mb-4 border border-slate-800 animate-pulse">
                  <QrCode className="w-10 h-10 text-slate-700" />
                </div>
              )}
              <p className="text-xs font-mono text-emerald-400 flex items-center gap-1 mb-1">
                <QrCode className="w-3.5 h-3.5" /> Escanea con el segundo dispositivo
              </p>
              <p className="text-[11px] text-slate-500">
                El enlace contiene el token seguro en el fragmento de URL (#) sin enviarlo en claro al servidor.
              </p>
            </div>

            {/* Right: Pairing Key Display & Actions */}
            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-emerald-400" /> Pairing Key de Un Solo Uso
                  </span>
                  <button
                    onClick={handleGeneratePairingKey}
                    disabled={isCreating}
                    className="text-[11px] text-emerald-400 hover:text-emerald-300 flex items-center gap-1 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${isCreating ? 'animate-spin' : ''}`} /> Nueva Clave
                  </button>
                </label>

                {/* Big Plaintext Key Display */}
                <div className="bg-slate-950 border border-emerald-500/40 rounded-2xl p-4 text-center font-mono tracking-wider text-xl font-extrabold text-emerald-400 shadow-inner flex items-center justify-between">
                  <span>{pairingKey || 'Cargando...'}</span>
                  <button
                    onClick={handleCopyKey}
                    disabled={!pairingKey}
                    className="p-2 hover:bg-slate-800 rounded-xl transition-all text-slate-300 hover:text-emerald-300"
                    title="Copiar Clave"
                  >
                    {copiedKey ? <Check className="w-5 h-5 text-emerald-400" /> : <Copy className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              {/* Waiting Status */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4 text-emerald-400 animate-spin" />
                </div>
                <div className="text-xs">
                  <p className="font-semibold text-slate-200">Esperando que el Usuario B ingrese la clave...</p>
                  <p className="text-[11px] text-slate-400">
                    Expira en 15 minutos. Al ser utilizada, quedará invalidada inmediatamente.
                  </p>
                </div>
              </div>

              {/* Copy Shareable Link */}
              <button
                onClick={handleCopyLink}
                disabled={!pairingKey}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold py-3 px-4 rounded-xl text-xs transition-all shadow-lg shadow-emerald-950/50 flex items-center justify-center gap-2"
              >
                {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedLink ? '¡Enlace Seguro Copiado!' : 'Copiar Enlace de Vinculación Completo'}
              </button>
            </div>
          </div>

          {/* Security Features Info Box */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-slate-800/80 text-[11px] text-slate-400">
            <div className="flex items-center gap-2 bg-slate-950/40 p-2.5 rounded-xl border border-slate-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Representación Hashed SHA-256 en servidor</span>
            </div>
            <div className="flex items-center gap-2 bg-slate-950/40 p-2.5 rounded-xl border border-slate-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Token de un solo uso e invalidación inmediata</span>
            </div>
            <div className="flex items-center gap-2 bg-slate-950/40 p-2.5 rounded-xl border border-slate-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Cifrado E2EE Signal ECDH P-256</span>
            </div>
          </div>
        </div>
      )}

      {/* Tab Content 2: Join / Consume Pairing Session */}
      {activeTab === 'join' && (
        <form onSubmit={handleConsumeKey} className="space-y-5">
          {consumeError && (
            <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 p-3.5 rounded-2xl text-xs flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
              <span>{consumeError}</span>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-slate-300 mb-1.5 block">
              Pairing Key (proporcionada por el Usuario A)
            </label>
            <input
              type="text"
              value={inputKey}
              onChange={(e) => setInputKey(e.target.value.toUpperCase())}
              placeholder="CP-7F4K-92MX-Q8TZ"
              className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3.5 text-lg font-mono text-emerald-300 focus:outline-none focus:border-emerald-500 uppercase tracking-widest"
              required
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Formato: CP-XXXX-XXXX-XXXX. También puedes escanear el código QR del Usuario A.
            </p>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 mb-1.5 block">
              Nombre de tu Dispositivo
            </label>
            <input
              type="text"
              value={inputDeviceName}
              onChange={(e) => setInputDeviceName(e.target.value)}
              placeholder="ej. iPhone 15 Pro / Laptop Personal"
              className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 text-sm text-slate-200 focus:outline-none focus:border-emerald-500"
              required
            />
          </div>

          <button
            type="submit"
            disabled={isConsuming || !inputKey.trim()}
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold py-3.5 px-6 rounded-2xl text-sm transition-all shadow-lg shadow-emerald-950/50 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isConsuming ? (
              <RefreshCw className="w-5 h-5 animate-spin" />
            ) : (
              <>
                Validar Clave y Completar Vinculación <ArrowRight className="w-5 h-5" />
              </>
            )}
          </button>

          <p className="text-[11px] text-slate-500 text-center">
            Al validar, el servidor verificará el hash SHA-256 de la clave y registrará tu clave pública ECDH de forma segura. La clave será destruida tras este paso.
          </p>
        </form>
      )}
    </div>
  );
};
