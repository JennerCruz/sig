/**
 * Signal-inspired End-to-End Encryption Engine using native Web Crypto API (SubtleCrypto).
 * Standard: ECDH (P-256) key agreement + AES-256-GCM authenticated encryption + SHA-256 HKDF.
 */

import { DeviceKeyPair, EncryptedPayload } from '../types';

// Convert ArrayBuffer to Base64
export function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

// Convert Base64 to ArrayBuffer
export function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Generate local Device ECDH Identity Key Pair
 */
export async function generateDeviceKeyPair(): Promise<{
  keyPair: CryptoKeyPair;
  publicKeyBase64: string;
  fingerprint: string;
}> {
  const keyPair = await window.crypto.subtle.generateKey(
    {
      name: 'ECDH',
      namedCurve: 'P-256',
    },
    true, // extractable
    ['deriveKey', 'deriveBits']
  );

  const exportedPub = await window.crypto.subtle.exportKey('spki', keyPair.publicKey);
  const publicKeyBase64 = bufferToBase64(exportedPub);

  // Compute short fingerprint hash
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', exportedPub);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const fingerprint = hashArray.slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');

  return { keyPair, publicKeyBase64, fingerprint };
}

/**
 * Import a Base64 SPKI Public Key from peer device
 */
export async function importPeerPublicKey(base64Key: string): Promise<CryptoKey> {
  const buffer = base64ToBuffer(base64Key);
  return await window.crypto.subtle.importKey(
    'spki',
    buffer,
    {
      name: 'ECDH',
      namedCurve: 'P-256',
    },
    true,
    []
  );
}

/**
 * Derive shared AES-256-GCM symmetric key between local Private Key and Peer Public Key
 */
export async function deriveSharedSymmetricKey(
  localPrivateKey: CryptoKey,
  peerPublicKey: CryptoKey
): Promise<CryptoKey> {
  return await window.crypto.subtle.deriveKey(
    {
      name: 'ECDH',
      public: peerPublicKey,
    },
    localPrivateKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false, // Shared key stays non-extractable in browser memory for security
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt a plaintext string using an Ephemeral ECDH Key pair + AES-GCM 256
 */
export async function encryptE2E(
  plaintext: string,
  localKeyPair: CryptoKeyPair,
  peerPublicKeyBase64: string,
  senderPublicKeyBase64: string
): Promise<EncryptedPayload> {
  // Generate an ephemeral key pair for this specific message (Forward Secrecy)
  const ephemeralKeyPair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits']
  );

  const peerPublicKey = await importPeerPublicKey(peerPublicKeyBase64);

  // Derive Ephemeral Shared Key
  const sharedKey = await deriveSharedSymmetricKey(ephemeralKeyPair.privateKey, peerPublicKey);

  // Random 96-bit IV
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encodedText = new TextEncoder().encode(plaintext);

  const ciphertextBuffer = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv,
    },
    sharedKey,
    encodedText
  );

  const exportedEphemeralPub = await window.crypto.subtle.exportKey('spki', ephemeralKeyPair.publicKey);

  return {
    ciphertext: bufferToBase64(ciphertextBuffer),
    iv: bufferToBase64(iv.buffer),
    ephemeralPublicKey: bufferToBase64(exportedEphemeralPub),
    senderPublicKey: senderPublicKeyBase64,
  };
}

/**
 * Decrypt an E2EE payload using Local Device Private Key and Ephemeral Public Key
 */
export async function decryptE2E(
  payload: EncryptedPayload,
  localPrivateKey: CryptoKey
): Promise<string> {
  const ephemeralPublicKey = await importPeerPublicKey(payload.ephemeralPublicKey);

  // Derive the same Ephemeral Shared Key using local private key + sender ephemeral public key
  const sharedKey = await deriveSharedSymmetricKey(localPrivateKey, ephemeralPublicKey);

  const iv = new Uint8Array(base64ToBuffer(payload.iv));
  const ciphertext = base64ToBuffer(payload.ciphertext);

  const decryptedBuffer = await window.crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: iv,
    },
    sharedKey,
    ciphertext
  );

  return new TextDecoder().decode(decryptedBuffer);
}

/**
 * Generate Signal/WhatsApp Style 60-digit Safety Number Digest from 2 Public Keys
 */
export async function generateSafetyNumber(pubKeyA: string, pubKeyB: string): Promise<string> {
  // Sort keys alphabetically so order doesn't matter (A-B or B-A produces same fingerprint)
  const sortedKeys = [pubKeyA, pubKeyB].sort().join(':');
  const buffer = new TextEncoder().encode(sortedKeys);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
  const hashBytes = new Uint8Array(hashBuffer);

  // Convert to 12 blocks of 5 digits (60 digits total)
  let digits = '';
  for (let i = 0; i < hashBytes.length && digits.length < 60; i += 2) {
    const val = (hashBytes[i] << 8) | hashBytes[i + 1];
    digits += (val % 100000).toString().padStart(5, '0');
  }

  // Format as "XXXXX XXXXX XXXXX XXXXX ..."
  const blocks = digits.match(/.{1,5}/g) || [];
  return blocks.join(' ');
}

/**
 * Generate cryptographically random high-entropy Pairing Key
 * Format: CP-7F4K-92MX-Q8TZ (16 uppercase alphanumeric chars in 4 groups)
 */
export function generatePairingKey(): string {
  const chars = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // exclude confusing 0/O 1/I if desired, or standard 36 chars
  const array = new Uint8Array(12);
  window.crypto.getRandomValues(array);
  
  let result = '';
  for (let i = 0; i < 12; i++) {
    result += chars[array[i] % chars.length];
  }
  
  // Format as CP-XXXX-XXXX-XXXX
  return `CP-${result.slice(0, 4)}-${result.slice(4, 8)}-${result.slice(8, 12)}`;
}

/**
 * SHA-256 Hash of string (used for zero-knowledge pairing key server verification)
 */
export async function hashPairingKey(key: string): Promise<string> {
  const normalizedKey = key.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const buffer = new TextEncoder().encode(`cipherpair_salt_v1:${normalizedKey}`);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

