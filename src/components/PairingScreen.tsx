import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ShieldCheck, Copy, Check, QrCode, Smartphone, ExternalLink, RefreshCw, Lock, Zap } from 'lucide-react';

interface Props {
  currentRoomId: string;
  myDeviceId: string;
  myDeviceName: string;
  publicKeyBase64: string;
  onJoinRoom: (roomId: string, deviceName: string) => void;
  peerConnected: boolean;
  peerDeviceName?: string;
  onSimulatePeer: () => void;
}

export const PairingScreen: React.FC<Props> = ({
  currentRoomId,
  myDeviceId,
  myDeviceName,
  publicKeyBase64,
  onJoinRoom,
  peerConnected,
  peerDeviceName,
  onSimulatePeer,
}) => {
  const [inputRoomId, setInputRoomId] = useState(currentRoomId);
  const [inputDeviceName, setInputDeviceName] = useState(myDeviceName);
  const [copied, setCopied] = useState(false);

  // Generate complete pairing shareable link
  const shareUrl = `${window.location.origin}${window.location.pathname}?room=${inputRoomId}`;

  const handleCopy = () => {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleGenerateNewRoom = () => {
    const randomRoom = 'cipher-' + Math.random().toString(36).substring(2, 9);
    setInputRoomId(randomRoom);
    onJoinRoom(randomRoom, inputDeviceName);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputRoomId.trim()) {
      onJoinRoom(inputRoomId.trim(), inputDeviceName.trim() || 'Dispositivo ' + myDeviceId.slice(0, 4));
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto bg-slate-900/90 border border-slate-800 rounded-3xl p-6 md:p-8 shadow-2xl backdrop-blur-md text-slate-100 my-6 animate-fade-in">
      {/* Top Header Badge */}
      <div className="flex items-center justify-between mb-6 border-b border-slate-800/80 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-100 flex items-center gap-2">
              Vinculación Dual E2EE
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                Límite Strict 2
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              Conexión privada e inexpugnable exclusiva entre dos dispositivos.
            </p>
          </div>
        </div>

        {peerConnected && (
          <div className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 rounded-full text-xs text-emerald-400 font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Conectado con: {peerDeviceName || 'Susodicho 2'}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
        {/* Left Column: QR Code & Direct Scan */}
        <div className="flex flex-col items-center justify-center bg-slate-950/60 border border-slate-800/80 rounded-2xl p-6 text-center">
          <div className="bg-white p-3.5 rounded-2xl shadow-xl shadow-emerald-950/20 mb-4 border border-slate-200">
            <QRCodeSVG value={shareUrl} size={160} level="H" includeMargin={false} />
          </div>
          <p className="text-xs font-mono text-emerald-400 flex items-center gap-1 mb-1">
            <QrCode className="w-3.5 h-3.5" /> Escanea para conectar el segundo dispositivo
          </p>
          <p className="text-[11px] text-slate-500">
            Escanea con la cámara de tu teléfono móvil o comparte el enlace seguro.
          </p>
        </div>

        {/* Right Column: Connection Inputs & Actions */}
        <div className="space-y-4">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Código de Canal E2EE</span>
                <button
                  type="button"
                  onClick={handleGenerateNewRoom}
                  className="text-[11px] text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Generar Nuevo
                </button>
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inputRoomId}
                  onChange={(e) => setInputRoomId(e.target.value)}
                  placeholder="ej. canal-secreto-78"
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-mono text-emerald-300 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  className="bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs transition-all shadow-md shadow-emerald-950/50"
                >
                  Unirse
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-300 mb-1.5 block">
                Nombre de tu Dispositivo
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inputDeviceName}
                  onChange={(e) => setInputDeviceName(e.target.value)}
                  placeholder="ej. Dispositivo Alfa"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </form>

          {/* Copy Share URL */}
          <div className="pt-2">
            <button
              onClick={handleCopy}
              className="w-full bg-slate-800/80 hover:bg-slate-800 text-slate-200 border border-slate-700/60 rounded-xl py-2.5 px-4 text-xs font-medium transition-all flex items-center justify-center gap-2"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-slate-400" />}
              {copied ? '¡Enlace Copiado al Portapapeles!' : 'Copiar Enlace para el Susodicho'}
            </button>
          </div>

          {/* Simulator Quick Action for testing */}
          <div className="pt-2 border-t border-slate-800/80">
            <button
              onClick={onSimulatePeer}
              className="w-full bg-emerald-950/40 hover:bg-emerald-900/40 border border-emerald-500/30 text-emerald-300 rounded-xl py-2.5 px-4 text-xs font-semibold transition-all flex items-center justify-center gap-2 group"
            >
              <Zap className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
              Simular / Conectar 2do Dispositivo en Nueva Pestaña
            </button>
            <p className="text-[10px] text-slate-500 text-center mt-1.5">
              Abre el enlace en otra pestaña para probar la mensajería cifrada E2E en tiempo real entre los 2 usuarios.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
