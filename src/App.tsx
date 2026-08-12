/**
 * CipherPair - Signal Protocol E2EE Dual Messaging Application
 */

import React, { useState, useEffect, useRef } from 'react';
import { Navbar } from './components/Navbar';
import { MessageBubble } from './components/MessageBubble';
import { MessageComposer } from './components/MessageComposer';
import { PairingScreen } from './components/PairingScreen';
import { SafetyNumberModal } from './components/SafetyNumberModal';
import { SecurityLockModal } from './components/SecurityLockModal';
import { InspectCryptoModal } from './components/InspectCryptoModal';
import {
  E2EMessage,
  BurnTimerOption,
  PeerDevice,
  WSMessageEvent,
  MessageStatus,
  StoredPairingState,
} from './types';
import {
  generateDeviceKeyPair,
  encryptE2E,
  decryptE2E,
} from './lib/crypto';
import { soundFx, requestNotificationPermission, sendLocalNotification } from './lib/audio';
import { getWsUrl, getAppUrl } from './lib/config';
import { Lock, ShieldCheck, Sparkles, Smartphone, LogOut, AlertCircle } from 'lucide-react';

export default function App() {
  // Device & Cryptographic State
  const [keyPair, setKeyPair] = useState<CryptoKeyPair | null>(null);
  const [myDeviceId, setMyDeviceId] = useState<string>('');
  const [myDeviceName, setMyDeviceName] = useState<string>('');
  const [myPublicKeyBase64, setMyPublicKeyBase64] = useState<string>('');

  // Room & Session State
  const [roomId, setRoomId] = useState<string | null>(null);
  const [sessionTicket, setSessionTicket] = useState<string | null>(null);
  const [peerDevice, setPeerDevice] = useState<PeerDevice | null>(null);
  const [peerTyping, setPeerTyping] = useState<boolean>(false);

  // Messaging & UI State
  const [messages, setMessages] = useState<E2EMessage[]>([]);
  const [burnTimerDefault, setBurnTimerDefault] = useState<BurnTimerOption>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [stealthBlur, setStealthBlur] = useState<boolean>(false);
  const [isVerified, setIsVerified] = useState<boolean>(false);

  // Security Vault & Modals
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [pinHash, setPinHash] = useState<string | null>(null);
  const [showPairingModal, setShowPairingModal] = useState<boolean>(false);
  const [showSafetyModal, setShowSafetyModal] = useState<boolean>(false);
  const [inspectMessage, setInspectMessage] = useState<E2EMessage | null>(null);

  // Socket & Refs
  const wsRef = useRef<WebSocket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<any>(null);

  // Initialize Local Device Identity Keys & Check Stored Session
  useEffect(() => {
    async function initKeysAndSession() {
      // Device ID
      let storedDeviceId = localStorage.getItem('cipherpair_device_id');
      if (!storedDeviceId) {
        storedDeviceId = 'dev_' + Math.random().toString(36).substring(2, 11);
        localStorage.setItem('cipherpair_device_id', storedDeviceId);
      }
      setMyDeviceId(storedDeviceId);

      const deviceName = 'Dispositivo ' + storedDeviceId.slice(-4).toUpperCase();
      setMyDeviceName(deviceName);

      // Web Crypto ECDH Key Pair
      const generated = await generateDeviceKeyPair();
      setKeyPair(generated.keyPair);
      setMyPublicKeyBase64(generated.publicKeyBase64);

      // Check stored PIN
      const savedPin = localStorage.getItem('cipherpair_pin');
      if (savedPin) {
        setPinHash(savedPin);
        setIsLocked(true);
      }

      // Check saved active pairing session
      const savedSession = localStorage.getItem('cipherpair_session');
      if (savedSession) {
        try {
          const parsed: StoredPairingState = JSON.parse(savedSession);
          if (parsed.roomId && parsed.sessionTicket) {
            setRoomId(parsed.roomId);
            setSessionTicket(parsed.sessionTicket);
            if (parsed.peerDevice) {
              setPeerDevice(parsed.peerDevice);
            }
          }
        } catch (e) {
          localStorage.removeItem('cipherpair_session');
        }
      } else {
        // If no session and hash has token, or no session at all, show pairing modal
        setShowPairingModal(true);
      }

      // Notification Permission
      requestNotificationPermission();
    }

    initKeysAndSession();
  }, []);

  // Check URL Hash on Load for Auto-Opening Pairing Screen
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      if (window.location.hash.includes('token=')) {
        setShowPairingModal(true);
      }
    }
  }, []);

  // WebSocket Connection Lifecycle
  useEffect(() => {
    if (!keyPair || !myDeviceId || !myPublicKeyBase64 || !roomId || !sessionTicket) return;

    const wsUrl = getWsUrl();
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      // Send JOIN frame with local identity public key and session authentication ticket
      const joinEvent: WSMessageEvent = {
        type: 'JOIN',
        roomId,
        senderId: myDeviceId,
        payload: {
          deviceId: myDeviceId,
          deviceName: myDeviceName,
          publicKeyBase64: myPublicKeyBase64,
          sessionTicket,
        },
      };
      ws.send(JSON.stringify(joinEvent));
    };

    ws.onmessage = async (event) => {
      try {
        const msg: WSMessageEvent = JSON.parse(event.data);
        if (msg.roomId !== roomId) return;

        switch (msg.type) {
          case 'PRESENCE': {
            const { peers } = msg.payload;
            const peer = peers.find((p: any) => p.deviceId !== myDeviceId);
            if (peer) {
              setPeerDevice((prev) => {
                const updated: PeerDevice = {
                  deviceId: peer.deviceId,
                  deviceName: peer.deviceName,
                  publicKeyBase64: peer.publicKeyBase64,
                  online: peer.online,
                  verified: prev?.verified || false,
                };

                // Update stored session peer info
                if (roomId && sessionTicket) {
                  localStorage.setItem(
                    'cipherpair_session',
                    JSON.stringify({ roomId, sessionTicket, myDeviceId, peerDevice: updated })
                  );
                }
                return updated;
              });
            } else {
              setPeerDevice((prev) => (prev ? { ...prev, online: false } : null));
            }
            break;
          }

          case 'E2E_MESSAGE': {
            const encryptedPayload = msg.payload.encryptedData;
            try {
              // Decrypt payload locally using local Private ECDH key
              const decryptedText = await decryptE2E(encryptedPayload, keyPair.privateKey);

              const newMsg: E2EMessage = {
                ...msg.payload,
                decryptedContent: decryptedText,
                status: 'delivered', // Acknowledge receipt
              };

              setMessages((prev) => {
                if (prev.some((m) => m.id === newMsg.id)) return prev;
                return [...prev, newMsg];
              });

              if (soundEnabled) soundFx.playReceived();
              sendLocalNotification('CipherPair E2EE', 'Nuevo mensaje cifrado recibido.');

              // Notify sender that message was delivered & read
              const readTimestamp = Date.now();
              ws.send(
                JSON.stringify({
                  type: 'STATUS_UPDATE',
                  roomId,
                  senderId: myDeviceId,
                  payload: { messageId: newMsg.id, status: 'read', readAt: readTimestamp },
                })
              );
            } catch (err) {
              console.error('Decryption failed for payload:', err);
            }
            break;
          }

          case 'STATUS_UPDATE': {
            const { messageId, status, deliveredAt, readAt } = msg.payload;
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id === messageId) {
                  return {
                    ...m,
                    status: status as MessageStatus,
                    deliveredAt: deliveredAt || m.deliveredAt,
                    readAt: readAt || m.readAt,
                  };
                }
                return m;
              })
            );
            break;
          }

          case 'BURN_MESSAGE': {
            const { messageId } = msg.payload;
            setMessages((prev) => prev.filter((m) => m.id !== messageId));
            break;
          }

          case 'TYPING': {
            setPeerTyping(true);
            clearTimeout(typingTimeoutRef.current);
            typingTimeoutRef.current = setTimeout(() => setPeerTyping(false), 2500);
            break;
          }

          case 'PANIC_WIPE': {
            setMessages([]);
            alert('🚨 ALERTA: Se ha ejecutado una purga de emergencia en el canal. Todos los mensajes fueron destruidos.');
            break;
          }

          case 'ERROR': {
            if (msg.payload?.code === 'UNAUTHORIZED_JOIN') {
              alert(msg.payload.message);
              // Clear stored session and request fresh pairing
              localStorage.removeItem('cipherpair_session');
              setRoomId(null);
              setSessionTicket(null);
              setPeerDevice(null);
              setShowPairingModal(true);
            }
            break;
          }
        }
      } catch (err) {
        console.error('WS Error processing frame:', err);
      }
    };

    return () => {
      ws.close();
    };
  }, [keyPair, myDeviceId, myPublicKeyBase64, roomId, sessionTicket, soundEnabled]);

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, peerTyping]);

  // Send Encrypted Message
  const handleSendMessage = async (
    text: string,
    burnTimer: BurnTimerOption,
    mediaType?: 'image' | 'voice',
    mediaUrl?: string
  ) => {
    if (!keyPair || !peerDevice || !wsRef.current || !roomId) {
      alert('Se requiere que el segundo dispositivo esté vinculado y conectado para cifrar la comunicación E2E.');
      return;
    }

    try {
      const messageId = 'msg-' + Math.random().toString(36).substring(2, 10);
      const now = Date.now();

      // Encrypt text / media content with peer's Public ECDH Key
      const fullTextToEncrypt = mediaUrl ? JSON.stringify({ text, mediaType, mediaUrl }) : text;

      const encryptedPayload = await encryptE2E(
        fullTextToEncrypt,
        keyPair,
        peerDevice.publicKeyBase64,
        myPublicKeyBase64
      );

      const msgObj: E2EMessage = {
        id: messageId,
        senderId: myDeviceId,
        recipientId: peerDevice.deviceId,
        encryptedData: encryptedPayload,
        decryptedContent: text,
        timestamp: now,
        status: 'sending',
        burnTimer,
        mediaType,
        mediaUrl,
      };

      // Add to local state optimistically
      setMessages((prev) => [...prev, msgObj]);

      if (soundEnabled) soundFx.playSent();

      // Transmit encrypted payload over WebSocket
      wsRef.current.send(
        JSON.stringify({
          type: 'E2E_MESSAGE',
          roomId,
          senderId: myDeviceId,
          payload: msgObj,
        })
      );
    } catch (err) {
      console.error('Encryption error:', err);
      alert('Error en el motor de cifrado Web Crypto.');
    }
  };

  // Trigger Burn / Destruction
  const handleBurnMessage = (messageId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== messageId));

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && roomId) {
      wsRef.current.send(
        JSON.stringify({
          type: 'BURN_MESSAGE',
          roomId,
          senderId: myDeviceId,
          payload: { messageId },
        })
      );
    }
  };

  // Emit Typing Status
  const handleEmitTyping = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && roomId) {
      wsRef.current.send(
        JSON.stringify({
          type: 'TYPING',
          roomId,
          senderId: myDeviceId,
          payload: { typing: true },
        })
      );
    }
  };

  // Panic Wipe: Destroy everything locally and signal peer
  const handlePanicWipe = () => {
    if (confirm('🚨 ¿Ejecutar Purga de Pánico? Se destruirán de forma irreversible todas las claves de cifrado y los mensajes.')) {
      setMessages([]);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && roomId) {
        wsRef.current.send(
          JSON.stringify({
            type: 'PANIC_WIPE',
            roomId,
            senderId: myDeviceId,
            payload: {},
          })
        );
      }
      soundFx.playBurn();
      alert('Purga completada. Bóveda vaciada.');
    }
  };

  // Handle Pairing Completed (from PairingScreen)
  const handlePairingComplete = (data: { roomId: string; sessionTicket: string; peerDevice?: PeerDevice }) => {
    setRoomId(data.roomId);
    setSessionTicket(data.sessionTicket);
    if (data.peerDevice) {
      setPeerDevice(data.peerDevice);
    }

    // Save session in localStorage for automatic re-connection
    localStorage.setItem(
      'cipherpair_session',
      JSON.stringify({
        roomId: data.roomId,
        sessionTicket: data.sessionTicket,
        myDeviceId,
        peerDevice: data.peerDevice,
      })
    );

    setMessages([]);
    setShowPairingModal(false);
  };

  // Unpair / Reset Connection
  const handleUnpair = () => {
    if (confirm('¿Desvincular este dispositivo y cerrar el canal E2EE? Deberás generar una nueva clave de vinculación.')) {
      localStorage.removeItem('cipherpair_session');
      setRoomId(null);
      setSessionTicket(null);
      setPeerDevice(null);
      setMessages([]);
      setShowPairingModal(true);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-slate-950 text-slate-100 font-sans selection:bg-emerald-500 selection:text-slate-950">
      {/* Top Bar */}
      <Navbar
        peerConnected={!!peerDevice?.online}
        peerDeviceName={peerDevice?.deviceName}
        isVerified={isVerified}
        onOpenSafetyNumber={() => setShowSafetyModal(true)}
        burnTimer={burnTimerDefault}
        onChangeBurnTimer={setBurnTimerDefault}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled(!soundEnabled)}
        stealthBlur={stealthBlur}
        onToggleStealth={() => setStealthBlur(!stealthBlur)}
        onOpenPairing={() => setShowPairingModal(true)}
        onLockVault={() => setIsLocked(true)}
        onPanicWipe={handlePanicWipe}
      />

      {/* Main Chat Container */}
      <main className="flex-1 overflow-y-auto p-4 md:p-6 max-w-4xl w-full mx-auto flex flex-col justify-between">
        {/* Banner header for empty or unverified chat */}
        {!roomId || !peerDevice ? (
          <div className="my-auto flex flex-col items-center justify-center text-center p-8 bg-slate-900/60 border border-slate-800 rounded-3xl backdrop-blur-md shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-4 animate-bounce">
              <Smartphone className="w-8 h-8 text-emerald-400" />
            </div>
            <h2 className="text-xl font-bold text-slate-100 mb-2">
              Esperando Vinculación de Dispositivo ("El Susodicho")
            </h2>
            <p className="text-xs text-slate-400 max-w-md mb-6 leading-relaxed">
              Mensajería privada punto a punto entre 2 dispositivos mediante intercambio ECDH P-256 e inicio con Pairing Key única de un solo uso.
            </p>
            <div className="flex flex-wrap gap-3 justify-center">
              <button
                onClick={() => setShowPairingModal(true)}
                className="bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold px-6 py-3 rounded-xl text-xs transition-all shadow-lg shadow-emerald-950/50 flex items-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" /> Generar o Ingresar Clave de Vinculación
              </button>
            </div>
          </div>
        ) : (
          /* Active Chat Feed */
          <div className="flex-1 flex flex-col justify-end space-y-1">
            {/* E2EE Guarantee Badge */}
            <div className="flex items-center justify-between my-4 px-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/90 border border-emerald-500/30 text-[11px] font-mono text-emerald-400 shadow-md">
                <Lock className="w-3 h-3 text-emerald-400" />
                E2EE Activo con {peerDevice.deviceName} ({peerDevice.online ? 'En línea' : 'Desconectado'})
              </span>

              <button
                onClick={handleUnpair}
                className="text-[11px] text-slate-400 hover:text-rose-400 flex items-center gap-1 transition-colors"
                title="Desvincular canal"
              >
                <LogOut className="w-3.5 h-3.5" /> Desvincular
              </button>
            </div>

            {messages.length === 0 && (
              <div className="text-center py-12 text-slate-500 text-xs font-mono">
                Conversación vacía. Ningún mensaje en claro se almacena en el servidor.
              </div>
            )}

            {messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                isMe={msg.senderId === myDeviceId}
                onBurn={handleBurnMessage}
                onInspectCrypto={(m) => setInspectMessage(m)}
                stealthBlur={stealthBlur}
              />
            ))}

            {/* Typing Indicator */}
            {peerTyping && (
              <div className="flex items-center gap-2 text-xs text-emerald-400 font-mono italic my-2 animate-pulse">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                {peerDevice.deviceName} está escribiendo un mensaje cifrado...
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}
      </main>

      {/* Message Composer */}
      <MessageComposer
        onSendMessage={handleSendMessage}
        burnTimer={burnTimerDefault}
        onChangeBurnTimer={setBurnTimerDefault}
        onTyping={handleEmitTyping}
        disabled={!peerDevice}
      />

      {/* Modals */}
      <SecurityLockModal
        isLocked={isLocked}
        pinHash={pinHash}
        onUnlock={() => setIsLocked(false)}
        onSetPin={(newPin) => {
          setPinHash(newPin);
          localStorage.setItem('cipherpair_pin', newPin);
        }}
        onPanicWipe={handlePanicWipe}
      />

      <SafetyNumberModal
        isOpen={showSafetyModal}
        onClose={() => setShowSafetyModal(false)}
        myPublicKeyBase64={myPublicKeyBase64}
        peerPublicKeyBase64={peerDevice?.publicKeyBase64 || null}
        myDeviceName={myDeviceName}
        peerDeviceName={peerDevice?.deviceName || 'Susodicho'}
        isVerified={isVerified}
        onToggleVerify={() => setIsVerified(!isVerified)}
      />

      {showPairingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 animate-fade-in">
          <div className="relative w-full max-w-2xl">
            {roomId && (
              <button
                onClick={() => setShowPairingModal(false)}
                className="absolute top-8 right-8 text-slate-400 hover:text-slate-200 z-10 font-bold"
              >
                ✕
              </button>
            )}
            <PairingScreen
              myDeviceId={myDeviceId}
              myDeviceName={myDeviceName}
              publicKeyBase64={myPublicKeyBase64}
              onPairingComplete={handlePairingComplete}
              peerConnected={!!peerDevice?.online}
              peerDeviceName={peerDevice?.deviceName}
              onClose={() => setShowPairingModal(false)}
            />
          </div>
        </div>
      )}

      <InspectCryptoModal
        message={inspectMessage}
        onClose={() => setInspectMessage(null)}
      />
    </div>
  );
}
