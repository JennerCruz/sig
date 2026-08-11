import React, { useState, useEffect } from 'react';
import { Check, CheckCheck, Clock, Flame, Lock, Eye, EyeOff, ShieldCheck, Play, Pause } from 'lucide-react';
import { E2EMessage } from '../types';
import { soundFx } from '../lib/audio';

interface Props {
  message: E2EMessage;
  isMe: boolean;
  onBurn: (messageId: string) => void;
  onInspectCrypto: (msg: E2EMessage) => void;
  stealthBlur: boolean;
}

export const MessageBubble: React.FC<Props> = ({
  message,
  isMe,
  onBurn,
  onInspectCrypto,
  stealthBlur,
}) => {
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [isRevealed, setIsRevealed] = useState(!stealthBlur);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  // Self-destruct timer logic once read
  useEffect(() => {
    if (message.burnTimer === 0) return;

    // Timer starts when recipient reads the message, or immediately for sender
    const isTriggered = isMe || message.status === 'read' || message.burnTimer === -1;

    if (isTriggered && message.readAt) {
      const durationSec = message.burnTimer === -1 ? 5 : message.burnTimer; // 5s for burn-after-read
      const expiry = message.readAt + durationSec * 1000;

      const interval = setInterval(() => {
        const remaining = Math.max(0, Math.ceil((expiry - Date.now()) / 1000));
        setTimeLeft(remaining);

        if (remaining <= 0) {
          clearInterval(interval);
          soundFx.playBurn();
          onBurn(message.id);
        }
      }, 500);

      return () => clearInterval(interval);
    }
  }, [message.readAt, message.status, message.burnTimer, isMe]);

  const togglePlayAudio = () => {
    if (!message.mediaUrl) return;
    if (!audioRef.current) {
      audioRef.current = new Audio(message.mediaUrl);
      audioRef.current.onended = () => setIsPlayingAudio(false);
    }

    if (isPlayingAudio) {
      audioRef.current.pause();
      setIsPlayingAudio(false);
    } else {
      audioRef.current.play();
      setIsPlayingAudio(true);
    }
  };

  const formattedTime = new Date(message.timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className={`flex flex-col mb-3 animate-fade-in ${isMe ? 'items-end' : 'items-start'}`}>
      <div
        className={`relative max-w-[85%] sm:max-w-md rounded-2xl p-3.5 shadow-lg border transition-all ${
          isMe
            ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-50 rounded-br-none'
            : 'bg-slate-900 border-slate-800 text-slate-100 rounded-bl-none'
        }`}
      >
        {/* Anti-peek Blur Toggle Bar */}
        {stealthBlur && (
          <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-white/10 text-[10px] text-slate-400">
            <span className="flex items-center gap-1 font-mono">
              <Lock className="w-3 h-3 text-emerald-400" />
              Modo Anti-Miradas
            </span>
            <button
              onClick={() => setIsRevealed(!isRevealed)}
              className="text-emerald-400 hover:underline flex items-center gap-1 font-medium"
            >
              {isRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              {isRevealed ? 'Ocultar' : 'Revelar'}
            </button>
          </div>
        )}

        {/* Message Content */}
        <div
          className={`transition-all duration-300 ${
            stealthBlur && !isRevealed ? 'blur-md select-none pointer-events-none' : 'blur-none'
          }`}
        >
          {/* Media Content */}
          {message.mediaType === 'image' && message.mediaUrl && (
            <div className="mb-2 overflow-hidden rounded-xl border border-slate-700/60 max-w-xs">
              <img src={message.mediaUrl} alt="Imagen Cifrada" className="w-full object-cover max-h-60" />
            </div>
          )}

          {message.mediaType === 'voice' && message.mediaUrl && (
            <div className="flex items-center gap-3 bg-slate-950/50 p-2.5 rounded-xl border border-slate-800 my-1">
              <button
                onClick={togglePlayAudio}
                className="w-8 h-8 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center font-bold hover:scale-105 transition-transform"
              >
                {isPlayingAudio ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <div className="flex-1">
                <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                  <div className={`h-full bg-emerald-400 ${isPlayingAudio ? 'animate-pulse w-full' : 'w-0'}`} />
                </div>
                <span className="text-[10px] font-mono text-slate-400 mt-1 block">Audio E2EE</span>
              </div>
            </div>
          )}

          {/* Text Content */}
          <p className="text-sm leading-relaxed whitespace-pre-wrap break-words font-sans font-normal">
            {message.decryptedContent || '[Mensaje Cifrado]'}
          </p>
        </div>

        {/* Footer Meta Bar */}
        <div className="flex items-center justify-between gap-3 mt-2 text-[10px] text-slate-400 border-t border-white/5 pt-1.5">
          {/* Left: Disappearing Timer & Crypto Inspector */}
          <div className="flex items-center gap-2">
            {message.burnTimer !== 0 && (
              <span className="flex items-center gap-1 font-mono text-amber-400 font-medium bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded-md">
                <Flame className="w-3 h-3 animate-bounce text-amber-400" />
                {timeLeft !== null ? `${timeLeft}s` : `${message.burnTimer}s`}
              </span>
            )}

            <button
              onClick={() => onInspectCrypto(message)}
              className="text-slate-500 hover:text-emerald-400 font-mono text-[9px] flex items-center gap-1 transition-colors"
              title="Inspeccionar Cifrado E2E Base64/IV"
            >
              <ShieldCheck className="w-3 h-3 text-emerald-500" />
              E2E RAW
            </button>
          </div>

          {/* Right: Timestamp & Delivery/Read Status */}
          <div className="flex items-center gap-1.5 font-mono">
            <span>{formattedTime}</span>

            {isMe && (
              <span>
                {message.status === 'sending' && <Clock className="w-3 h-3 text-slate-500 animate-spin" />}
                {message.status === 'sent' && <Check className="w-3 h-3 text-slate-400" />}
                {message.status === 'delivered' && (
                  <CheckCheck className="w-3.5 h-3.5 text-slate-400" title="Entregado en dispositivo" />
                )}
                {message.status === 'read' && (
                  <CheckCheck className="w-3.5 h-3.5 text-sky-400 font-bold" title="Leído por el susodicho" />
                )}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
