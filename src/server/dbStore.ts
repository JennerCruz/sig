import fs from 'fs';
import path from 'path';
import pkg from 'pg';
const { Pool } = pkg;

export interface PendingPairingData {
  pairingId: string;
  hashedKey: string;
  roomId: string;
  creatorDeviceId: string;
  creatorDeviceName: string;
  creatorPublicKeyBase64: string;
  creatorSessionTicket: string;
  expiresAt: number;
  used: boolean;
  consumerDevice?: {
    deviceId: string;
    deviceName: string;
    publicKeyBase64: string;
    sessionTicket: string;
  };
}

export interface PairedDeviceData {
  roomId: string;
  deviceId: string;
  deviceName: string;
  publicKeyBase64: string;
  sessionTicket: string;
  createdAt: number;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const FILE_PATH = path.join(DATA_DIR, 'pairings_store.json');

let pgPool: InstanceType<typeof Pool> | null = null;
let usePostgres = false;

// In-Memory Cache
const pendingPairingsCache = new Map<string, PendingPairingData>();
const pairedDevicesCache = new Map<string, Map<string, PairedDeviceData>>(); // roomId -> (deviceId -> device)

/**
 * Initialize Database Store (PostgreSQL / PostgREST or File-Backed Durable JSON)
 */
export async function initDbStore() {
  const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.SQL_HOST;

  if (dbUrl) {
    try {
      console.log('🔗 Connecting to PostgreSQL database for persistent device pairings...');
      if (process.env.SQL_HOST && !dbUrl.startsWith('postgres')) {
        pgPool = new Pool({
          host: process.env.SQL_HOST,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          ssl: false,
        });
      } else {
        pgPool = new Pool({
          connectionString: dbUrl,
          ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
        });
      }

      // Create Tables if not exist
      await pgPool.query(`
        CREATE TABLE IF NOT EXISTS pending_pairings (
          pairing_id TEXT PRIMARY KEY,
          hashed_key TEXT NOT NULL,
          room_id TEXT NOT NULL,
          creator_device_id TEXT NOT NULL,
          creator_device_name TEXT,
          creator_public_key TEXT NOT NULL,
          creator_session_ticket TEXT NOT NULL,
          expires_at BIGINT NOT NULL,
          used BOOLEAN DEFAULT FALSE,
          consumer_device_json JSONB
        );

        CREATE TABLE IF NOT EXISTS paired_devices (
          room_id TEXT NOT NULL,
          device_id TEXT NOT NULL,
          device_name TEXT NOT NULL,
          public_key_base64 TEXT NOT NULL,
          session_ticket TEXT NOT NULL,
          created_at BIGINT NOT NULL,
          PRIMARY KEY (room_id, device_id)
        );
      `);

      usePostgres = true;
      console.log('✅ PostgreSQL database tables verified/created successfully.');
      await loadFromPostgres();
      return;
    } catch (err) {
      console.warn('⚠️ Could not connect to PostgreSQL database. Falling back to durable file-backed store:', err);
    }
  }

  // Fallback to File-Backed Store
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (fs.existsSync(FILE_PATH)) {
    try {
      const raw = fs.readFileSync(FILE_PATH, 'utf-8');
      const data = JSON.parse(raw);

      if (data.pendingPairings) {
        for (const item of data.pendingPairings) {
          if (item.expiresAt > Date.now()) {
            pendingPairingsCache.set(item.pairingId, item);
          }
        }
      }

      if (data.pairedDevices) {
        for (const item of data.pairedDevices) {
          if (!pairedDevicesCache.has(item.roomId)) {
            pairedDevicesCache.set(item.roomId, new Map());
          }
          pairedDevicesCache.get(item.roomId)!.set(item.deviceId, item);
        }
      }
      console.log(`✅ Loaded ${pendingPairingsCache.size} pending pairings and ${data.pairedDevices?.length || 0} device pairings from file store.`);
    } catch (e) {
      console.error('Error parsing local file store, initializing fresh:', e);
    }
  }
}

async function loadFromPostgres() {
  if (!pgPool) return;

  try {
    const resPairings = await pgPool.query('SELECT * FROM pending_pairings WHERE expires_at > $1', [Date.now()]);
    for (const row of resPairings.rows) {
      pendingPairingsCache.set(row.pairing_id, {
        pairingId: row.pairing_id,
        hashedKey: row.hashed_key,
        roomId: row.room_id,
        creatorDeviceId: row.creator_device_id,
        creatorDeviceName: row.creator_device_name,
        creatorPublicKeyBase64: row.creator_public_key,
        creatorSessionTicket: row.creator_session_ticket,
        expiresAt: Number(row.expires_at),
        used: row.used,
        consumerDevice: row.consumer_device_json ? row.consumer_device_json : undefined,
      });
    }

    const resDevices = await pgPool.query('SELECT * FROM paired_devices');
    for (const row of resDevices.rows) {
      if (!pairedDevicesCache.has(row.room_id)) {
        pairedDevicesCache.set(row.room_id, new Map());
      }
      pairedDevicesCache.get(row.room_id)!.set(row.device_id, {
        roomId: row.room_id,
        deviceId: row.device_id,
        deviceName: row.device_name,
        publicKeyBase64: row.public_key_base64,
        sessionTicket: row.session_ticket,
        createdAt: Number(row.created_at),
      });
    }
    console.log(`✅ Loaded ${pendingPairingsCache.size} pending pairings and ${resDevices.rows.length} paired devices from PostgreSQL.`);
  } catch (err) {
    console.error('Error loading data from PostgreSQL:', err);
  }
}

function saveToFileStore() {
  if (usePostgres) return;
  try {
    const pendingList: PendingPairingData[] = [];
    pendingPairingsCache.forEach((val) => {
      if (val.expiresAt > Date.now()) {
        pendingList.push(val);
      }
    });

    const deviceList: PairedDeviceData[] = [];
    pairedDevicesCache.forEach((devMap) => {
      devMap.forEach((dev) => deviceList.push(dev));
    });

    const payload = JSON.stringify({ pendingPairings: pendingList, pairedDevices: deviceList }, null, 2);
    fs.writeFileSync(FILE_PATH, payload, 'utf-8');
  } catch (err) {
    console.error('Error writing to file store:', err);
  }
}

// Public DB API

export function getPendingPairings(): Map<string, PendingPairingData> {
  return pendingPairingsCache;
}

export function getPairedDevicesMap(): Map<string, Map<string, PairedDeviceData>> {
  return pairedDevicesCache;
}

export async function savePendingPairing(data: PendingPairingData) {
  pendingPairingsCache.set(data.pairingId, data);

  if (usePostgres && pgPool) {
    try {
      await pgPool.query(
        `INSERT INTO pending_pairings 
         (pairing_id, hashed_key, room_id, creator_device_id, creator_device_name, creator_public_key, creator_session_ticket, expires_at, used, consumer_device_json)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (pairing_id) DO UPDATE SET
           used = EXCLUDED.used,
           consumer_device_json = EXCLUDED.consumer_device_json`,
        [
          data.pairingId,
          data.hashedKey,
          data.roomId,
          data.creatorDeviceId,
          data.creatorDeviceName,
          data.creatorPublicKeyBase64,
          data.creatorSessionTicket,
          data.expiresAt,
          data.used,
          data.consumerDevice ? JSON.stringify(data.consumerDevice) : null,
        ]
      );
    } catch (err) {
      console.error('Error saving pending pairing to PostgreSQL:', err);
    }
  } else {
    saveToFileStore();
  }
}

export async function savePairedDevice(device: PairedDeviceData) {
  if (!pairedDevicesCache.has(device.roomId)) {
    pairedDevicesCache.set(device.roomId, new Map());
  }
  pairedDevicesCache.get(device.roomId)!.set(device.deviceId, device);

  if (usePostgres && pgPool) {
    try {
      await pgPool.query(
        `INSERT INTO paired_devices
         (room_id, device_id, device_name, public_key_base64, session_ticket, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (room_id, device_id) DO UPDATE SET
           device_name = EXCLUDED.device_name,
           public_key_base64 = EXCLUDED.public_key_base64,
           session_ticket = EXCLUDED.session_ticket`,
        [
          device.roomId,
          device.deviceId,
          device.deviceName,
          device.publicKeyBase64,
          device.sessionTicket,
          device.createdAt,
        ]
      );
    } catch (err) {
      console.error('Error saving paired device to PostgreSQL:', err);
    }
  } else {
    saveToFileStore();
  }
}

export async function purgeRoomFromDb(roomId: string) {
  pairedDevicesCache.delete(roomId);

  if (usePostgres && pgPool) {
    try {
      await pgPool.query('DELETE FROM paired_devices WHERE room_id = $1', [roomId]);
      await pgPool.query('DELETE FROM pending_pairings WHERE room_id = $1', [roomId]);
    } catch (err) {
      console.error('Error purging room from PostgreSQL:', err);
    }
  } else {
    saveToFileStore();
  }
}
