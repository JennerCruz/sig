import React, { useState, useEffect } from 'react';
import { ShieldCheck, ShieldAlert, X, Check, QrCode, Lock, Key, Copy } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { generateSafetyNumber } from '../lib/crypto';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  myPublicKeyBase64: string;
  peerPublicKeyBase64: string | null;
  myDeviceName: string;
  peerDeviceName: string;
  isVerified: boolean;
  onToggleVerify: () => void;
}

export const SafetyNumberModal: React.FC<Props> = ({
  isOpen,
  onClose,
  myPublicKeyBase64,
  peerPublicKeyBase64,
  myDeviceName,
  peerDeviceName,
  isVerified,
  onToggleVerify,
}) => {
  const [safetyNumber, setSafetyNumber] = useState<string>('Cargando huella...');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen && peerPublicKeyBase64) {
      generateSafetyNumber(myPublicKeyBase64, peerPublicKeyBase64).then((num) => {
        setSafetyNumber(num);
      });
    }
  }, [isOpen, myPublicKeyBase64, peerPublicKeyBase64]);

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(safetyNumber);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const blocks = safetyNumber.split(' ');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 animate-fade-in">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl text-slate-100 relative max-h-[90vh] overflow-y-auto">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-slate-200 p-1 rounded-lg hover:bg-slate-800 transition-all"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shadow-inner">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
              Número de Seguridad Cifrado
              {isVerified ? (
                <span className="text-[10px] font-mono uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <Check className="w-3 h-3" /> Verificado
                </span>
              ) : (
                <span className="text-[10px] font-mono uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full flex items-center gap-1">
                  Sin Confirmar
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-400">
              Protocolo Signal E2E (ECDH Curve P-256 / SHA-256)
            </p>
          </div>
        </div>

        {peerPublicKeyBase64 ? (
          <div className="space-y-6">
            <p className="text-xs text-slate-300 leading-relaxed bg-slate-950/60 p-3.5 rounded-xl border border-slate-800">
              Compara estos números de seguridad con <span className="text-emerald-400 font-semibold">{peerDeviceName}</span> en persona o por otro canal para confirmar que nadie está interceptando la comunicación (Ataques MITM).
            </p>

            {/* QR Code Comparison */}
            <div className="flex justify-center my-2">
              <div className="bg-white p-3 rounded-2xl shadow-xl">
                <QRCodeSVG value={safetyNumber} size={150} level="M" />
              </div>
            </div>

            {/* 60-digit Grid */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3 text-xs text-slate-400 border-b border-slate-800 pb-2">
                <span className="font-mono text-[11px] uppercase tracking-wider">Digest de Huella de Claves</span>
                <button
                  onClick={handleCopy}
                  className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1 text-[11px] font-medium"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? '¡Copiado!' : 'Copiar Código'}
                </button>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 font-mono text-center">
                {blocks.map((block, idx) => (
                  <div
                    key={idx}
                    className="bg-slate-900 border border-slate-800/80 rounded-lg py-2 px-1 text-sm font-semibold text-emerald-400 tracking-wider shadow-inner"
                  >
                    {block}
                  </div>
                ))}
              </div>
            </div>

            {/* Action Verify Toggle */}
            <div className="pt-2">
              <button
                onClick={onToggleVerify}
                className={`w-full py-3 px-4 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 shadow-lg ${
                  isVerified
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-slate-950 shadow-emerald-950/50'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                {isVerified ? 'Marcar como No Confirmado' : 'Marcar este Código como Verificado'}
              </button>
            </div>
          </div>
        ) : (
          <div className="text-center py-8 bg-slate-950/50 rounded-2xl border border-slate-800 p-6">
            <ShieldAlert className="w-10 h-10 text-amber-400 mx-auto mb-3 animate-bounce" />
            <p className="text-sm font-medium text-slate-200">Esperando conexión del segundo dispositivo...</p>
            <p className="text-xs text-slate-400 mt-1">
              Una vez que el susodicho se conecte al canal, se calculará el código de seguridad cruzado.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
