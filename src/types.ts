/**
 * CipherPair - E2EE Dual Messaging Types
 */

export type BurnTimerOption = 0 | 5 | 10 | 30 | 60 | 300 | -1; // -1 means "Burn immediately after reading"

export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read';

export interface EncryptedPayload {
  ciphertext: string; // Base64 encoded
  iv: string;         // Base64 encoded initialization vector
  ephemeralPublicKey: string; // Base64 exported JWK/SPKI key for ECDH
  senderPublicKey: string;    // Base64 sender identity public key
}

export interface E2EMessage {
  id: string;
  senderId: string;
  recipientId: string;
  encryptedData: EncryptedPayload;
  decryptedContent?: string; // Only populated locally on client after decryption
  timestamp: number;
  status: MessageStatus;
  burnTimer: BurnTimerOption; // in seconds
  deliveredAt?: number;
  readAt?: number;
  expiresAt?: number; // Calculated timestamp when message will auto-destroy
  mediaType?: 'text' | 'image' | 'voice';
  mediaUrl?: string; // Decrypted data URL locally
}

export interface DeviceKeyPair {
  publicKey: CryptoKey;
  privateKey: CryptoKey;
  publicKeyBase64: string;
  fingerprint: string;
}

export interface PeerDevice {
  deviceId: string;
  deviceName: string;
  publicKeyBase64: string;
  online: boolean;
  verified: boolean;
  lastSeen?: number;
}

export interface RoomSession {
  roomId: string;
  myDeviceId: string;
  sessionTicket?: string;
  peerDevice?: PeerDevice;
  burnTimerDefault: BurnTimerOption;
  isLocked: boolean;
  pinHash?: string;
  stealthMode: boolean;
}

export interface PairingSessionData {
  pairingKey: string;     // Plaintext pairing key CP-XXXX-XXXX-XXXX
  pairingId: string;      // Server pairing ID
  roomId: string;         // Channel room ID
  sessionTicket: string;  // Ticket for WS join
  expiresAt: number;      // Expiration timestamp
}

export interface StoredPairingState {
  roomId: string;
  sessionTicket: string;
  myDeviceId: string;
  peerDevice?: PeerDevice;
}

export interface WSMessageEvent {
  type: 'JOIN' | 'PRESENCE' | 'E2E_MESSAGE' | 'STATUS_UPDATE' | 'BURN_MESSAGE' | 'TYPING' | 'PANIC_WIPE' | 'ERROR';
  payload: any;
  roomId: string;
  senderId: string;
}
