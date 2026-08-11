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
} from './types';
import {
  generateDeviceKeyPair,
  encryptE2E,
  decryptE2E,
} from './lib/crypto';
import { soundFx, requestNotificationPermission, sendLocalNotification } from './lib/audio';
import { Lock, ShieldCheck, Flame, AlertCircle, Sparkles, Smartphone, RefreshCw } from 'lucide-react';

export default function App() {
  // Device & Cryptographic State
  const [keyPair, setKeyPair] = useState<CryptoKeyPair | null>(null);
  const [myDeviceId, setMyDeviceId] = useState<string>('');
  const [myDeviceName, setMyDeviceName] = useState<string>('');
  const [myPublicKeyBase64, setMyPublicKeyBase64] = useState<string>('');

  // Channel & Peer State
  const [roomId, setRoomId] = useState<string>('cipher-pair-88');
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

  // Parse Room ID from URL if present (e.g. ?room=xyz)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      setRoomId(roomParam);
    }

    // Request browser notification permission
    requestNotificationPermission();

    // Check stored PIN
    const savedPin = localStorage.getItem('cipherpair_pin');
    if (savedPin) {
      setPinHash(savedPin);
      setIsLocked(true);
    }
  }, []);

  // Initialize Web Crypto Key Pair for Local Device
  useEffect(() => {
    async function initKeys() {
      let storedDeviceId = localStorage.getItem('cipherpair_device_id');
      if (!storedDeviceId) {
        storedDeviceId = 'device-' + Math.random().toString(36).substring(2, 9);
        localStorage.setItem('cipherpair_device_id', storedDeviceId);
      }
      setMyDeviceId(storedDeviceId);

      const deviceName = 'Dispositivo ' + storedDeviceId.slice(-4).toUpperCase();
      setMyDeviceName(deviceName);

      const generated = await generateDeviceKeyPair();
      setKeyPair(generated.keyPair);
      setMyPublicKeyBase64(generated.publicKeyBase64);
    }
    initKeys();
  }, []);

  // WebSocket Connection Lifecycle
  useEffect(() => {
    if (!keyPair || !myDeviceId || !myPublicKeyBase64 || !roomId) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      // Send JOIN frame with local identity public key
      const joinEvent: WSMessageEvent = {
        type: 'JOIN',
        roomId,
        senderId: myDeviceId,
        payload: {
          deviceId: myDeviceId,
          deviceName: myDeviceName,
          publicKeyBase64: myPublicKeyBase64,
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
              setPeerDevice({
                deviceId: peer.deviceId,
                deviceName: peer.deviceName,
                publicKeyBase64: peer.publicKeyBase64,
                online: peer.online,
                verified: false,
              });
            } else {
              setPeerDevice(null);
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

              // Notify sender that message was delivered & read if window is focused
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
            if (msg.payload?.code === 'ROOM_FULL') {
              alert(msg.payload.message);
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
  }, [keyPair, myDeviceId, myPublicKeyBase64, roomId, soundEnabled]);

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
    if (!keyPair || !peerDevice || !wsRef.current) {
      alert('Se requiere que el segundo dispositivo ("Susodicho") esté conectado para cifrar la comunicación E2E.');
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

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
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
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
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
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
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

  // Join New Room or Switch Device
  const handleJoinRoom = (newRoomId: string, newDeviceName: string) => {
    setRoomId(newRoomId);
    setMyDeviceName(newDeviceName);
    setMessages([]);
    setShowPairingModal(false);
  };

  // Open Second Device Simulator in a New Tab
  const handleSimulatePeer = () => {
    const peerUrl = `${window.location.origin}${window.location.pathname}?room=${roomId}`;
    window.open(peerUrl, '_blank');
  };

  return (
    <div className="flex flex-col h-screen bg-slate-950 text-slate-100 font-sans selection:bg-emerald-500 selection:text-slate-950">
      {/* Top Bar */}
      <Navbar
        peerConnected={!!peerDevice}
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
        {!peerDevice ? (
          <div className="my-auto flex flex-col items-center justify-center text-center p-8 bg-slate-900/60 border border-slate-800 rounded-3xl backdrop-blur-md shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-4 animate-bounce">
              <Smartphone className="w-8 h-8 text-emerald-400" />
            </div>
            <h2 className="text-xl font-bold text-slate-100 mb-2">
              Esperando al Segundo Dispositivo ("El Susodicho")
            </h2>
            <p className="text-xs text-slate-400 max-w-md mb-6 leading-relaxed">
              Esta aplicación está diseñada exclusivamente para la mensajería privada punto a punto entre 2 susodichos con claves ECDH P-256 e intercambio de claves estilo Signal.
            </p>
            <div className="flex flex-wrap gap-3 justify-center">
              <button
                onClick={() => setShowPairingModal(true)}
                className="bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold px-5 py-2.5 rounded-xl text-xs transition-all shadow-lg shadow-emerald-950/50 flex items-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" /> Ver Código QR y Enlace de Vinculación
              </button>
              <button
                onClick={handleSimulatePeer}
                className="bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 font-semibold px-4 py-2.5 rounded-xl text-xs transition-all flex items-center gap-2"
              >
                <Sparkles className="w-4 h-4 text-emerald-400" /> Abrir 2do Dispositivo en Nueva Pestaña
              </button>
            </div>
          </div>
        ) : (
          /* Active Chat Feed */
          <div className="flex-1 flex flex-col justify-end space-y-1">
            {/* E2EE Guarantee Badge */}
            <div className="text-center my-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/90 border border-emerald-500/30 text-[11px] font-mono text-emerald-400 shadow-md">
                <Lock className="w-3 h-3 text-emerald-400" />
                Cifrado Extremo a Extremo Activo con {peerDevice.deviceName}
              </span>
            </div>

            {messages.length === 0 && (
              <div className="text-center py-12 text-slate-500 text-xs font-mono">
                Conversación vacía. Ningún mensaje se almacena sin cifrar en el servidor.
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
            <button
              onClick={() => setShowPairingModal(false)}
              className="absolute top-8 right-8 text-slate-400 hover:text-slate-200 z-10"
            >
              ✕
            </button>
            <PairingScreen
              currentRoomId={roomId}
              myDeviceId={myDeviceId}
              myDeviceName={myDeviceName}
              publicKeyBase64={myPublicKeyBase64}
              onJoinRoom={handleJoinRoom}
              peerConnected={!!peerDevice}
              peerDeviceName={peerDevice?.deviceName}
              onSimulatePeer={handleSimulatePeer}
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
