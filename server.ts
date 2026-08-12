import express from 'express';
import path from 'path';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import crypto from 'crypto';
import {
  initDbStore,
  savePendingPairing,
  savePairedDevice,
  purgeRoomFromDb,
  getPendingPairings,
  getPairedDevicesMap,
  PendingPairingData,
} from './src/server/dbStore.ts';

interface ClientSocket extends WebSocket {
  roomId?: string;
  deviceId?: string;
  deviceName?: string;
  publicKeyBase64?: string;
  sessionTicket?: string;
  isAlive?: boolean;
}

const app = express();
const server = createServer(app);
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());

// In-Memory Ephemeral Storage for Active Sockets and Message Queues
interface RoomDevice {
  deviceId: string;
  deviceName: string;
  publicKeyBase64: string;
  sessionTicket: string;
  socket?: ClientSocket;
}

interface PairedRoom {
  roomId: string;
  devices: Map<string, RoomDevice>;
  messages: Map<string, any>;
  createdAt: number;
}

const pairedRooms = new Map<string, PairedRoom>(); // roomId -> PairedRoom

// Helper function to get or hydrate a paired room from DB store
function getOrCreateRoom(roomId: string): PairedRoom {
  if (!pairedRooms.has(roomId)) {
    const room: PairedRoom = {
      roomId,
      devices: new Map(),
      messages: new Map(),
      createdAt: Date.now(),
    };

    // Hydrate registered devices from DB store
    const dbDevicesMap = getPairedDevicesMap().get(roomId);
    if (dbDevicesMap) {
      dbDevicesMap.forEach((dbDev) => {
        room.devices.set(dbDev.deviceId, {
          deviceId: dbDev.deviceId,
          deviceName: dbDev.deviceName,
          publicKeyBase64: dbDev.publicKeyBase64,
          sessionTicket: dbDev.sessionTicket,
        });
      });
    }

    pairedRooms.set(roomId, room);
  }
  return pairedRooms.get(roomId)!;
}

// REST API Endpoints

// 1. Create a Secure Single-Use Pairing Session
app.post('/api/pairing/create', async (req, res) => {
  try {
    const { hashedKey, creatorDeviceId, creatorDeviceName, creatorPublicKeyBase64 } = req.body;

    if (!hashedKey || !creatorDeviceId || !creatorPublicKeyBase64) {
      return res.status(400).json({ error: 'Parámetros de creación de vinculación faltantes' });
    }

    const pairingId = 'pair_' + crypto.randomBytes(12).toString('hex');
    const roomId = 'room_' + crypto.randomBytes(16).toString('hex');
    const creatorSessionTicket = 'st_' + crypto.randomBytes(24).toString('hex');
    const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes TTL

    const newPairing: PendingPairingData = {
      pairingId,
      hashedKey,
      roomId,
      creatorDeviceId,
      creatorDeviceName: creatorDeviceName || 'Dispositivo A',
      creatorPublicKeyBase64,
      creatorSessionTicket,
      expiresAt,
      used: false,
    };

    await savePendingPairing(newPairing);

    res.json({
      success: true,
      pairingId,
      roomId,
      creatorSessionTicket,
      expiresAt,
    });
  } catch (err) {
    console.error('Error creating pairing session:', err);
    res.status(500).json({ error: 'Error interno del servidor al crear vinculación' });
  }
});

// 2. Consume / Validate Pairing Key & Bind Both Devices
app.post('/api/pairing/consume', async (req, res) => {
  try {
    const { hashedKey, pairingId, consumerDeviceId, consumerDeviceName, consumerPublicKeyBase64 } = req.body;

    if (!hashedKey || !consumerDeviceId || !consumerPublicKeyBase64) {
      return res.status(400).json({ error: 'Parámetros de consumo de vinculación faltantes' });
    }

    const pendingPairings = getPendingPairings();

    // Find pairing session by pairingId or by matching hashedKey
    let session: PendingPairingData | undefined;
    if (pairingId && pendingPairings.has(pairingId)) {
      session = pendingPairings.get(pairingId);
    } else {
      // Find first unused matching session
      for (const p of pendingPairings.values()) {
        if (p.hashedKey === hashedKey && !p.used && p.expiresAt > Date.now()) {
          session = p;
          break;
        }
      }
    }

    if (!session) {
      return res.status(404).json({ error: 'La clave de vinculación es inválida o no fue encontrada.' });
    }

    if (session.used) {
      return res.status(410).json({ error: 'Esta clave de vinculación ya ha sido utilizada anteriormente (clave de un solo uso).' });
    }

    if (Date.now() > session.expiresAt) {
      pendingPairings.delete(session.pairingId);
      return res.status(410).json({ error: 'La clave de vinculación ha expirado (válida solo por 15 minutos).' });
    }

    if (session.creatorDeviceId === consumerDeviceId) {
      return res.status(400).json({ error: 'No puedes vincular el mismo dispositivo consigo mismo.' });
    }

    // Mark pairing key as CONSUMED / INVALIDATED immediately
    session.used = true;

    const consumerSessionTicket = 'st_' + crypto.randomBytes(24).toString('hex');
    session.consumerDevice = {
      deviceId: consumerDeviceId,
      deviceName: consumerDeviceName || 'Dispositivo B',
      publicKeyBase64: consumerPublicKeyBase64,
      sessionTicket: consumerSessionTicket,
    };

    await savePendingPairing(session);

    // Register room with BOTH devices authorized in DB store & memory
    const devA = {
      roomId: session.roomId,
      deviceId: session.creatorDeviceId,
      deviceName: session.creatorDeviceName,
      publicKeyBase64: session.creatorPublicKeyBase64,
      sessionTicket: session.creatorSessionTicket,
      createdAt: Date.now(),
    };

    const devB = {
      roomId: session.roomId,
      deviceId: consumerDeviceId,
      deviceName: consumerDeviceName || 'Dispositivo B',
      publicKeyBase64: consumerPublicKeyBase64,
      sessionTicket: consumerSessionTicket,
      createdAt: Date.now(),
    };

    await savePairedDevice(devA);
    await savePairedDevice(devB);

    const room = getOrCreateRoom(session.roomId);
    
    room.devices.set(session.creatorDeviceId, {
      deviceId: session.creatorDeviceId,
      deviceName: session.creatorDeviceName,
      publicKeyBase64: session.creatorPublicKeyBase64,
      sessionTicket: session.creatorSessionTicket,
    });

    room.devices.set(consumerDeviceId, {
      deviceId: consumerDeviceId,
      deviceName: consumerDeviceName || 'Dispositivo B',
      publicKeyBase64: consumerPublicKeyBase64,
      sessionTicket: consumerSessionTicket,
    });

    res.json({
      success: true,
      roomId: session.roomId,
      consumerSessionTicket,
      peerDevice: {
        deviceId: session.creatorDeviceId,
        deviceName: session.creatorDeviceName,
        publicKeyBase64: session.creatorPublicKeyBase64,
      },
    });
  } catch (err) {
    console.error('Error consuming pairing session:', err);
    res.status(500).json({ error: 'Error interno del servidor al procesar la vinculación' });
  }
});

// 3. Poll Pairing Status (User A waiting for User B)
app.get('/api/pairing/check/:pairingId', (req, res) => {
  const session = getPendingPairings().get(req.params.pairingId);
  if (!session) {
    return res.status(404).json({ paired: false, error: 'Sesión no encontrada o expirada' });
  }

  if (session.used && session.consumerDevice) {
    return res.json({
      paired: true,
      roomId: session.roomId,
      creatorSessionTicket: session.creatorSessionTicket,
      peerDevice: {
        deviceId: session.consumerDevice.deviceId,
        deviceName: session.consumerDevice.deviceName,
        publicKeyBase64: session.consumerDevice.publicKeyBase64,
      },
    });
  }

  res.json({
    paired: false,
    expired: Date.now() > session.expiresAt,
  });
});

// 4. Room Health & Status
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

app.get('/api/room/:roomId/status', (req, res) => {
  const room = getOrCreateRoom(req.params.roomId);
  const dbDevices = getPairedDevicesMap().get(req.params.roomId);

  if (!dbDevices && room.devices.size === 0) {
    return res.json({ exists: false, connectedDevices: 0 });
  }

  res.json({
    exists: true,
    connectedDevices: Array.from(room.devices.values()).filter(d => d.socket && d.socket.readyState === WebSocket.OPEN).length,
    registeredDevices: room.devices.size || (dbDevices ? dbDevices.size : 0),
  });
});

// WebSocket Server
const wss = new WebSocketServer({ server });

// Heartbeat ping interval
const heartbeatInterval = setInterval(() => {
  wss.clients.forEach((ws: ClientSocket) => {
    if (ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on('close', () => {
  clearInterval(heartbeatInterval);
});

wss.on('connection', (ws: ClientSocket) => {
  ws.isAlive = true;

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', async (data: string) => {
    try {
      const msg = JSON.parse(data);
      const { type, roomId, senderId, payload } = msg;

      if (!roomId) return;

      switch (type) {
        case 'JOIN': {
          const { deviceId, deviceName, publicKeyBase64, sessionTicket } = payload;

          const room = pairedRooms.get(roomId);

          // STRICT SECURITY: Room must exist AND device MUST be registered during pairing WITH valid ticket
          if (!room) {
            ws.send(
              JSON.stringify({
                type: 'ERROR',
                roomId,
                senderId: 'SERVER',
                payload: {
                  code: 'UNAUTHORIZED_JOIN',
                  message: 'Acceso denegado: La sala no existe o no se completó la vinculación con Pairing Key.',
                },
              })
            );
            return;
          }

          const registeredDevice = room.devices.get(deviceId);
          if (!registeredDevice || registeredDevice.sessionTicket !== sessionTicket) {
            ws.send(
              JSON.stringify({
                type: 'ERROR',
                roomId,
                senderId: 'SERVER',
                payload: {
                  code: 'UNAUTHORIZED_JOIN',
                  message: 'Acceso denegado: Dispositivo o ticket de sesión no autorizado para esta sala privada.',
                },
              })
            );
            return;
          }

          // Authorize and attach socket
          ws.roomId = roomId;
          ws.deviceId = deviceId;
          ws.deviceName = deviceName || registeredDevice.deviceName;
          ws.publicKeyBase64 = publicKeyBase64 || registeredDevice.publicKeyBase64;
          ws.sessionTicket = sessionTicket;

          registeredDevice.socket = ws;

          // Gather connected peer info
          const peers: any[] = [];
          room.devices.forEach((dev) => {
            const isOnline = dev.socket && dev.socket.readyState === WebSocket.OPEN;
            peers.push({
              deviceId: dev.deviceId,
              deviceName: dev.deviceName,
              publicKeyBase64: dev.publicKeyBase64,
              online: isOnline,
            });
          });

          // Send current presence list to newly joined device
          ws.send(
            JSON.stringify({
              type: 'PRESENCE',
              roomId,
              senderId: 'SERVER',
              payload: { peers, pendingMessages: Array.from(room.messages.values()) },
            })
          );

          // Broadcast presence update to partner device
          room.devices.forEach((dev) => {
            if (dev.deviceId !== deviceId && dev.socket && dev.socket.readyState === WebSocket.OPEN) {
              dev.socket.send(
                JSON.stringify({
                  type: 'PRESENCE',
                  roomId,
                  senderId: deviceId,
                  payload: { peers },
                })
              );
            }
          });
          break;
        }

        case 'E2E_MESSAGE': {
          const room = pairedRooms.get(roomId);
          if (!room || !ws.deviceId || !room.devices.has(ws.deviceId)) return;

          // Store encrypted message in ephemeral queue
          room.messages.set(payload.id, payload);

          // Broadcast to recipient
          room.devices.forEach((dev) => {
            if (dev.deviceId !== senderId && dev.socket && dev.socket.readyState === WebSocket.OPEN) {
              dev.socket.send(
                JSON.stringify({
                  type: 'E2E_MESSAGE',
                  roomId,
                  senderId,
                  payload,
                })
              );
            }
          });

          // Confirm SENT receipt back to sender
          ws.send(
            JSON.stringify({
              type: 'STATUS_UPDATE',
              roomId,
              senderId: 'SERVER',
              payload: { messageId: payload.id, status: 'sent', timestamp: Date.now() },
            })
          );
          break;
        }

        case 'STATUS_UPDATE': {
          const room = pairedRooms.get(roomId);
          if (!room || !ws.deviceId || !room.devices.has(ws.deviceId)) return;

          const { messageId, status, deliveredAt, readAt } = payload;
          const storedMsg = room.messages.get(messageId);
          if (storedMsg) {
            storedMsg.status = status;
            if (deliveredAt) storedMsg.deliveredAt = deliveredAt;
            if (readAt) storedMsg.readAt = readAt;
          }

          // Relay status (delivered/read) to all devices in room
          room.devices.forEach((dev) => {
            if (dev.socket && dev.socket.readyState === WebSocket.OPEN) {
              dev.socket.send(
                JSON.stringify({
                  type: 'STATUS_UPDATE',
                  roomId,
                  senderId,
                  payload,
                })
              );
            }
          });
          break;
        }

        case 'BURN_MESSAGE': {
          const room = pairedRooms.get(roomId);
          if (!room || !ws.deviceId || !room.devices.has(ws.deviceId)) return;

          const { messageId } = payload;
          room.messages.delete(messageId);

          // Broadcast burn command to both clients
          room.devices.forEach((dev) => {
            if (dev.socket && dev.socket.readyState === WebSocket.OPEN) {
              dev.socket.send(
                JSON.stringify({
                  type: 'BURN_MESSAGE',
                  roomId,
                  senderId,
                  payload: { messageId },
                })
              );
            }
          });
          break;
        }

        case 'TYPING': {
          const room = pairedRooms.get(roomId);
          if (!room || !ws.deviceId || !room.devices.has(ws.deviceId)) return;

          room.devices.forEach((dev) => {
            if (dev.deviceId !== senderId && dev.socket && dev.socket.readyState === WebSocket.OPEN) {
              dev.socket.send(
                JSON.stringify({
                  type: 'TYPING',
                  roomId,
                  senderId,
                  payload,
                })
              );
            }
          });
          break;
        }

        case 'PANIC_WIPE': {
          const room = pairedRooms.get(roomId);
          if (!room || !ws.deviceId || !room.devices.has(ws.deviceId)) return;

          // Purge room from server memory and persistent DB store completely!
          room.messages.clear();
          room.devices.clear();
          pairedRooms.delete(roomId);
          await purgeRoomFromDb(roomId);

          room.devices.forEach((dev) => {
            if (dev.socket && dev.socket.readyState === WebSocket.OPEN) {
              dev.socket.send(
                JSON.stringify({
                  type: 'PANIC_WIPE',
                  roomId,
                  senderId,
                  payload: { message: 'Canal y claves purgados por autodestrucción de pánico.' },
                })
              );
            }
          });
          break;
        }
      }
    } catch (e) {
      console.error('Error parsing WS message:', e);
    }
  });

  ws.on('close', () => {
    if (ws.roomId && ws.deviceId) {
      const room = pairedRooms.get(ws.roomId);
      if (room) {
        const device = room.devices.get(ws.deviceId);
        if (device) {
          device.socket = undefined;
        }

        // Broadcast presence offline update
        const remainingPeers: any[] = [];
        room.devices.forEach((dev) => {
          remainingPeers.push({
            deviceId: dev.deviceId,
            deviceName: dev.deviceName,
            publicKeyBase64: dev.publicKeyBase64,
            online: dev.socket && dev.socket.readyState === WebSocket.OPEN,
          });
        });

        room.devices.forEach((dev) => {
          if (dev.socket && dev.socket.readyState === WebSocket.OPEN) {
            dev.socket.send(
              JSON.stringify({
                type: 'PRESENCE',
                roomId: ws.roomId,
                senderId: 'SERVER',
                payload: { peers: remainingPeers },
              })
            );
          }
        });
      }
    }
  });
});

// Start Server with Vite or Static
async function startServer() {
  await initDbStore();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CipherPair E2EE Server running on port ${PORT}`);
  });
}

startServer();
