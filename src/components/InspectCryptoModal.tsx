import React from 'react';
import { ShieldCheck, X, Copy, Check, Lock, Key, Cpu } from 'lucide-react';
import { E2EMessage } from '../types';

interface Props {
  message: E2EMessage | null;
  onClose: () => void;
}

export const InspectCryptoModal: React.FC<Props> = ({ message, onClose }) => {
  const [copied, setCopied] = React.useState(false);

  if (!message) return null;

  const payloadJson = JSON.stringify(message.encryptedData, null, 2);

  const handleCopy = () => {
    navigator.clipboard.writeText(payloadJson);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 animate-fade-in">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl text-slate-100 relative">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-slate-200 p-1 rounded-lg hover:bg-slate-800"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
            <Cpu className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-100">Inspección de Cifrado E2E en Transmisión</h3>
            <p className="text-xs text-slate-400">Verificación Criptográfica Web Crypto API (SubtleCrypto)</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4 text-center">
          <div className="bg-slate-950 border border-slate-800 p-2.5 rounded-xl">
            <span className="text-[10px] text-slate-500 uppercase block font-mono">Algoritmo</span>
            <span className="text-xs font-bold font-mono text-emerald-400">AES-256-GCM</span>
          </div>
          <div className="bg-slate-950 border border-slate-800 p-2.5 rounded-xl">
            <span className="text-[10px] text-slate-500 uppercase block font-mono">Curva ECDH</span>
            <span className="text-xs font-bold font-mono text-emerald-400">NIST P-256</span>
          </div>
          <div className="bg-slate-950 border border-slate-800 p-2.5 rounded-xl col-span-2 sm:col-span-1">
            <span className="text-[10px] text-slate-500 uppercase block font-mono">Integridad Tag</span>
            <span className="text-xs font-bold font-mono text-emerald-400">GCM 128-bit Auth</span>
          </div>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 font-mono text-xs overflow-x-auto text-emerald-300 max-h-60 mb-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2 text-slate-400 text-[11px]">
            <span>Paquete Cifrado Transmitido al Servidor:</span>
            <button
              onClick={handleCopy}
              className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
            >
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copied ? '¡Copiado!' : 'Copiar JSON'}
            </button>
          </div>
          <pre className="whitespace-pre-wrap break-all text-[11px]">
            {payloadJson}
          </pre>
        </div>

        <p className="text-[11px] text-slate-400 bg-slate-950/40 p-3 rounded-xl border border-slate-800/80">
          🔒 <strong className="text-emerald-400">Garantía Cero Conocimiento:</strong> El servidor de retransmisión solo recibe este bloque Base64/IV. Sin las claves privadas locales almacenadas exclusivamente en los dispositivos, el mensaje es matemáticamente imposible de descifrar.
        </p>
      </div>
    </div>
  );
};
