import React, { useState, useRef } from 'react';
import { Send, Timer, Image, Mic, MicOff, Lock, Paperclip, X } from 'lucide-react';
import { BurnTimerOption } from '../types';

interface Props {
  onSendMessage: (text: string, burnTimer: BurnTimerOption, mediaType?: 'image' | 'voice', mediaUrl?: string) => void;
  burnTimer: BurnTimerOption;
  onChangeBurnTimer: (timer: BurnTimerOption) => void;
  onTyping: () => void;
  disabled: boolean;
}

export const MessageComposer: React.FC<Props> = ({
  onSendMessage,
  burnTimer,
  onChangeBurnTimer,
  onTyping,
  disabled,
}) => {
  const [text, setText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [showTimerPicker, setShowTimerPicker] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<any>(null);

  const handleSend = () => {
    if ((!text.trim() && !attachedImage) || disabled) return;

    if (attachedImage) {
      onSendMessage(text.trim() || '📷 Fotografía Cifrada', burnTimer, 'image', attachedImage);
      setAttachedImage(null);
    } else {
      onSendMessage(text.trim(), burnTimer, 'text');
    }

    setText('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    } else {
      onTyping();
    }
  };

  // Image upload preview
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setAttachedImage(event.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  // Voice recording logic
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorderRef.current = new MediaRecorder(stream);
      audioChunksRef.current = [];

      mediaRecorderRef.current.ondataavailable = (event) => {
        audioChunksRef.current.push(event.data);
      };

      mediaRecorderRef.current.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64Audio = reader.result as string;
          onSendMessage('🎤 Mensaje de Voz Cifrado', burnTimer, 'voice', base64Audio);
        };
        reader.readAsDataURL(audioBlob);

        // stop tracks
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorderRef.current.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerIntervalRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      console.error('Error accessing microphone:', err);
      alert('No se pudo acceder al micrófono para la nota de voz.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(timerIntervalRef.current);
    }
  };

  const timerLabels: Record<BurnTimerOption, string> = {
    0: 'Off',
    5: '5s',
    10: '10s',
    30: '30s',
    60: '1m',
    300: '5m',
    '-1': 'Destruir al Leer',
  };

  return (
    <div className="relative bg-slate-900 border-t border-slate-800 p-3 md:p-4 backdrop-blur-md">
      {/* Attached Image Preview */}
      {attachedImage && (
        <div className="mb-3 relative inline-block">
          <img
            src={attachedImage}
            alt="Adjunto"
            className="w-20 h-20 object-cover rounded-xl border border-emerald-500/40 shadow-lg"
          />
          <button
            onClick={() => setAttachedImage(null)}
            className="absolute -top-2 -right-2 bg-slate-900 text-rose-400 border border-slate-700 rounded-full p-1 hover:bg-slate-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Timer Picker Popover */}
      {showTimerPicker && (
        <div className="absolute bottom-full left-4 mb-2 bg-slate-900 border border-slate-700 rounded-2xl p-3 shadow-2xl z-30 flex flex-wrap gap-1.5 animate-fade-in max-w-xs">
          <div className="w-full text-[11px] font-semibold text-slate-400 mb-1 px-1">
            ⏱️ Autodestrucción de Mensajes
          </div>
          {([0, 5, 10, 30, 60, 300, -1] as BurnTimerOption[]).map((t) => (
            <button
              key={t}
              onClick={() => {
                onChangeBurnTimer(t);
                setShowTimerPicker(false);
              }}
              className={`px-2.5 py-1 text-xs rounded-xl font-mono transition-all ${
                burnTimer === t
                  ? 'bg-emerald-500 text-slate-950 font-bold shadow-md shadow-emerald-950/50'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {timerLabels[t]}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-end gap-2 max-w-4xl mx-auto">
        {/* Timer Toggle Badge */}
        <button
          type="button"
          onClick={() => setShowTimerPicker(!showTimerPicker)}
          className={`p-2.5 rounded-xl border transition-all flex items-center gap-1 text-xs font-mono font-medium ${
            burnTimer !== 0
              ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
              : 'bg-slate-800/80 border-slate-700/60 text-slate-400 hover:text-slate-200'
          }`}
          title="Configurar temporizador autodestrucción"
        >
          <Timer className="w-4 h-4 text-amber-400 animate-spin-slow" />
          <span className="hidden sm:inline">{timerLabels[burnTimer]}</span>
        </button>

        {/* Image Attachment Button */}
        <label className="p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 text-slate-400 hover:text-emerald-400 cursor-pointer transition-all">
          <Image className="w-4 h-4" />
          <input
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="hidden"
            disabled={disabled}
          />
        </label>

        {/* Voice Note Recording Bar or Text Area */}
        {isRecording ? (
          <div className="flex-1 bg-rose-950/30 border border-rose-500/40 rounded-2xl px-4 py-2.5 flex items-center justify-between text-rose-300 animate-pulse">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
              <span className="text-xs font-mono font-semibold">
                Grabando audio cifrado... {recordingSeconds}s
              </span>
            </div>
            <button
              onClick={stopRecording}
              className="bg-rose-600 hover:bg-rose-500 text-white p-1.5 rounded-xl text-xs font-bold transition-all"
            >
              <MicOff className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex-1 relative">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={disabled ? 'Esperando al susodicho para cifrar...' : 'Escribe un mensaje cifrado...'}
              disabled={disabled}
              rows={1}
              className="w-full bg-slate-950 border border-slate-800 rounded-2xl py-2.5 px-4 pr-10 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500/80 resize-none transition-all max-h-32"
            />
            <div className="absolute right-3 top-3 text-emerald-500/60">
              <Lock className="w-3.5 h-3.5" />
            </div>
          </div>
        )}

        {/* Mic or Send Button */}
        {!text.trim() && !attachedImage && !isRecording ? (
          <button
            type="button"
            onClick={startRecording}
            disabled={disabled}
            className="p-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-400 rounded-2xl transition-all disabled:opacity-50"
            title="Grabar nota de voz cifrada"
          >
            <Mic className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSend}
            disabled={disabled || (!text.trim() && !attachedImage)}
            className="p-3 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-600 text-slate-950 font-bold rounded-2xl transition-all shadow-lg shadow-emerald-950/50 flex items-center justify-center"
          >
            <Send className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
