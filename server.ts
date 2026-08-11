import express from 'express';
import path from 'path';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';

interface ClientSocket extends WebSocket {
  roomId?: string;
  deviceId?: string;
  deviceName?: string;
  publicKeyBase64?: string;
  isAlive?: boolean;
}

const app = express();
const server = createServer(app);
const PORT = 3000;

app.use(express.json());

// In-Memory Ephemeral Storage for Rooms & Encrypted Message Queues
// Remember: Server ONLY stores encrypted ciphertexts, never plaintexts!
interface Room {
  roomId: string;
  devices: Map<string, { deviceId: string; deviceName: string; publicKeyBase64: string; socket: ClientSocket }>;
  messages: Map<string, any>; // encrypted message queue
}

const rooms = new Map<string, Room>();

// WebSocket Server
const wss = new WebSocketServer({ server });

function getOrCreateRoom(roomId: string): Room {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      roomId,
      devices: new Map(),
      messages: new Map(),
    });
  }
  return rooms.get(roomId)!;
}

// Heartbeat ping interval to clean dead sockets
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

  ws.on('message', (data: string) => {
    try {
      const msg = JSON.parse(data);
      const { type, roomId, senderId, payload } = msg;

      if (!roomId) return;
      const room = getOrCreateRoom(roomId);

      switch (type) {
        case 'JOIN': {
          const { deviceId, deviceName, publicKeyBase64 } = payload;
          ws.roomId = roomId;
          ws.deviceId = deviceId;
          ws.deviceName = deviceName;
          ws.publicKeyBase64 = publicKeyBase64;

          // Check room capacity limit (max 2 devices for strict dual privacy)
          if (room.devices.size >= 2 && !room.devices.has(deviceId)) {
            ws.send(
              JSON.stringify({
                type: 'ERROR',
                roomId,
                senderId: 'SERVER',
                payload: { code: 'ROOM_FULL', message: 'Este canal E2EE ya tiene los 2 dispositivos vinculados.' },
              })
            );
            return;
          }

          room.devices.set(deviceId, { deviceId, deviceName, publicKeyBase64, socket: ws });

          // Gather connected peer info
          const peers: any[] = [];
          room.devices.forEach((dev) => {
            peers.push({
              deviceId: dev.deviceId,
              deviceName: dev.deviceName,
              publicKeyBase64: dev.publicKeyBase64,
              online: true,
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

          // Broadcast presence update to peer
          room.devices.forEach((dev) => {
            if (dev.deviceId !== deviceId && dev.socket.readyState === WebSocket.OPEN) {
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
          // Store encrypted message in ephemeral queue
          room.messages.set(payload.id, payload);

          // Broadcast to recipient
          room.devices.forEach((dev) => {
            if (dev.deviceId !== senderId && dev.socket.readyState === WebSocket.OPEN) {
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
          const { messageId, status, deliveredAt, readAt } = payload;
          const storedMsg = room.messages.get(messageId);
          if (storedMsg) {
            storedMsg.status = status;
            if (deliveredAt) storedMsg.deliveredAt = deliveredAt;
            if (readAt) storedMsg.readAt = readAt;
          }

          // Relay status (delivered/read) to all devices in room
          room.devices.forEach((dev) => {
            if (dev.socket.readyState === WebSocket.OPEN) {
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
          const { messageId } = payload;
          room.messages.delete(messageId);

          // Broadcast burn command to both clients
          room.devices.forEach((dev) => {
            if (dev.socket.readyState === WebSocket.OPEN) {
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
          room.devices.forEach((dev) => {
            if (dev.deviceId !== senderId && dev.socket.readyState === WebSocket.OPEN) {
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
          // Purge room from server memory completely!
          room.messages.clear();
          room.devices.forEach((dev) => {
            if (dev.socket.readyState === WebSocket.OPEN) {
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
      const room = rooms.get(ws.roomId);
      if (room) {
        room.devices.delete(ws.deviceId);
        // Broadcast presence offline update
        const remainingPeers: any[] = [];
        room.devices.forEach((dev) => {
          remainingPeers.push({
            deviceId: dev.deviceId,
            deviceName: dev.deviceName,
            publicKeyBase64: dev.publicKeyBase64,
            online: true,
          });
        });

        room.devices.forEach((dev) => {
          if (dev.socket.readyState === WebSocket.OPEN) {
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

// REST API Health & Room Info
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

app.get('/api/room/:roomId/status', (req, res) => {
  const room = rooms.get(req.params.roomId);
  if (!room) {
    return res.json({ exists: false, connectedDevices: 0 });
  }
  res.json({
    exists: true,
    connectedDevices: room.devices.size,
    deviceNames: Array.from(room.devices.values()).map((d) => d.deviceName),
  });
});

// Start Server with Vite or Static
async function startServer() {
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
    console.log(`CipherPair E2EE Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
