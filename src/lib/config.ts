/**
 * Configuration helper for API, WebSocket, and Application URLs.
 * Eliminates hardcoded localhost/IPs and dynamically resolves host & protocol for production/dev.
 */

export function getAppUrl(): string {
  // If explicitly configured in env
  const envAppUrl = import.meta.env.VITE_APP_URL || import.meta.env.APP_URL;
  if (envAppUrl && envAppUrl.trim() !== '') {
    return envAppUrl.replace(/\/$/, '');
  }
  
  // Default to current browser origin
  if (typeof window !== 'undefined' && window.location) {
    return window.location.origin;
  }

  return 'https://cipherpair.app';
}

export function getApiUrl(): string {
  const envApiUrl = import.meta.env.VITE_API_URL;
  if (envApiUrl && envApiUrl.trim() !== '') {
    return envApiUrl.replace(/\/$/, '');
  }

  if (typeof window !== 'undefined' && window.location) {
    return window.location.origin;
  }

  return '';
}

export function getWsUrl(): string {
  const envWsUrl = import.meta.env.VITE_WS_URL;
  if (envWsUrl && envWsUrl.trim() !== '') {
    return envWsUrl;
  }

  if (typeof window !== 'undefined' && window.location) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}`;
  }

  return 'wss://localhost:3000';
}
