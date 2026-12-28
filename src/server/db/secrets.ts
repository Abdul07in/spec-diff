import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { serverEnv } from '../env';
import { getDatabase } from './client';
import { encryptedSecrets } from './schema';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;

const g = globalThis as typeof globalThis & {
  __specDiffSecretKey?: Buffer;
  __specDiffSecretKeyWarned?: boolean;
};

function deriveKey(raw: string): Buffer {
  return crypto.createHash('sha256').update(raw, 'utf8').digest().subarray(0, KEY_BYTES);
}

/**
 * Resolves the AES-256-GCM encryption key for persisted secrets.
 * Priority:
 *  1. SPECDIFF_ENCRYPTION_KEY environment variable
 *  2. Local restricted-mode key file next to the SQLite database (0600)
 *  3. Ephemeral in-memory key (for :memory: databases or read-only filesystems)
 */
function getEncryptionKey(): Buffer {
  if (serverEnv.encryptionKey) {
    return deriveKey(serverEnv.encryptionKey);
  }
  if (g.__specDiffSecretKey) {
    return g.__specDiffSecretKey;
  }

  const dbPath = serverEnv.dbPath;
  if (dbPath !== ':memory:') {
    const keyPath = path.join(path.dirname(dbPath), '.master.key');
    try {
      if (fs.existsSync(keyPath)) {
        const stored = fs.readFileSync(keyPath, 'utf8').trim();
        if (stored.length >= 32) {
          const buf = Buffer.from(stored, 'base64');
          if (buf.length === KEY_BYTES) {
            g.__specDiffSecretKey = buf;
            return buf;
          }
        }
      }
      fs.mkdirSync(path.dirname(keyPath), { recursive: true });
      const generated = crypto.randomBytes(KEY_BYTES);
      fs.writeFileSync(keyPath, generated.toString('base64'), { mode: 0o600 });
      try {
        fs.chmodSync(keyPath, 0o600);
      } catch {
        // Best-effort on Windows
      }
      g.__specDiffSecretKey = generated;
      return generated;
    } catch {
      // Fall back to ephemeral in-memory key
    }
  }

  if (!g.__specDiffSecretKeyWarned) {
    g.__specDiffSecretKeyWarned = true;
    console.warn(
      '[SpecDiff] Using an ephemeral encryption key for stored secrets. Set SPECDIFF_ENCRYPTION_KEY for stable secret persistence across restarts.',
    );
  }
  const ephemeral = crypto.randomBytes(KEY_BYTES);
  g.__specDiffSecretKey = ephemeral;
  return ephemeral;
}

export function encryptValue(plaintext: string): {
  ciphertext: string;
  iv: string;
  authTag: string;
} {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

export function decryptValue(payload: {
  ciphertext: string;
  iv: string;
  authTag: string;
}): string {
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(payload.iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export async function saveEncryptedSecret(
  keyName: string,
  plaintext: string,
  expiresAt?: string | null,
): Promise<void> {
  const { db } = getDatabase();
  const encrypted = encryptValue(plaintext);
  const now = new Date().toISOString();

  await db
    .insert(encryptedSecrets)
    .values({
      key: keyName,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      expiresAt: expiresAt ?? null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: encryptedSecrets.key,
      set: {
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        expiresAt: expiresAt ?? null,
        updatedAt: now,
      },
    });
}

export async function readEncryptedSecret(keyName: string): Promise<string | null> {
  const { db } = getDatabase();
  const rows = await db
    .select()
    .from(encryptedSecrets)
    .where(eq(encryptedSecrets.key, keyName))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  if (row.expiresAt && new Date(row.expiresAt).getTime() <= Date.now()) {
    await deleteEncryptedSecret(keyName);
    return null;
  }

  try {
    return decryptValue({
      ciphertext: row.ciphertext,
      iv: row.iv,
      authTag: row.authTag,
    });
  } catch {
    // Key rotated or corrupted ciphertext — remove stale row safely
    await deleteEncryptedSecret(keyName).catch(() => {});
    return null;
  }
}

export async function deleteEncryptedSecret(keyName: string): Promise<void> {
  const { db } = getDatabase();
  await db.delete(encryptedSecrets).where(eq(encryptedSecrets.key, keyName));
}
