import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import {
  mkdir,
  readFile,
  readdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

function parseEncryptionKey(value) {
  const key = String(value ?? "").trim();
  if (!/^[a-f0-9]{64}$/i.test(key)) {
    throw new Error("SESSION_ENCRYPTION_KEY must be a 64-character hexadecimal key");
  }
  return Buffer.from(key, "hex");
}

function encryptJson(value, key) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const plaintext = Buffer.from(JSON.stringify(value), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString("base64");
}

function decryptJson(payload, key) {
  const buffer = Buffer.from(payload, "base64");
  const iv = buffer.subarray(0, IV_BYTES);
  const authTag = buffer.subarray(IV_BYTES, IV_BYTES + AUTH_TAG_BYTES);
  const encrypted = buffer.subarray(IV_BYTES + AUTH_TAG_BYTES);
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return JSON.parse(plaintext.toString("utf8"));
}

function sessionFileName(sessionId) {
  return `${createHash("sha256").update(sessionId).digest("hex")}.session`;
}

export function createSessionStore({ directory, encryptionKey }) {
  const key = parseEncryptionKey(encryptionKey);

  async function ensureDirectory() {
    await mkdir(directory, { recursive: true, mode: 0o700 });
  }

  async function write(sessionId, session) {
    await ensureDirectory();
    const filePath = path.join(directory, sessionFileName(sessionId));
    await writeFile(filePath, encryptJson(session, key), {
      encoding: "utf8",
      mode: 0o600,
    });
  }

  async function read(sessionId) {
    try {
      const filePath = path.join(directory, sessionFileName(sessionId));
      const payload = await readFile(filePath, "utf8");
      return decryptJson(payload, key);
    } catch (error) {
      if (error?.code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  return {
    async create(session) {
      const sessionId = randomBytes(32).toString("base64url");
      await write(sessionId, session);
      return sessionId;
    },

    async get(sessionId) {
      if (!sessionId) return null;
      const session = await read(sessionId);
      if (!session || !session.expiresAt) return null;
      if (Date.parse(session.expiresAt) <= Date.now()) {
        await this.delete(sessionId);
        return null;
      }
      return session;
    },

    async update(sessionId, session) {
      if (!sessionId) return false;
      const existing = await read(sessionId);
      if (!existing) return false;
      await write(sessionId, session);
      return true;
    },

    async replace(oldSessionId, session) {
      const newSessionId = await this.create(session);
      if (oldSessionId) {
        await this.delete(oldSessionId);
      }
      return newSessionId;
    },

    async delete(sessionId) {
      if (!sessionId) return;
      try {
        await unlink(path.join(directory, sessionFileName(sessionId)));
      } catch (error) {
        if (error?.code !== "ENOENT") {
          throw error;
        }
      }
    },

    async pruneExpired(now = Date.now()) {
      await ensureDirectory();
      const entries = await readdir(directory);
      for (const entry of entries) {
        if (!entry.endsWith(".session")) continue;
        const filePath = path.join(directory, entry);
        try {
          const payload = await readFile(filePath, "utf8");
          const session = decryptJson(payload, key);
          if (!session.expiresAt || Date.parse(session.expiresAt) <= now) {
            await unlink(filePath);
          }
        } catch {
          await unlink(filePath).catch(() => {});
        }
      }
    },
  };
}
