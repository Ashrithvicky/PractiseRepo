const FORMAT = 'staydesk-encrypted-backup';
const ITERATIONS = 600_000;
export const MAX_BACKUP_BYTES = 16 * 1024 * 1024;
export const MAX_ENCRYPTED_BACKUP_BYTES = Math.ceil((MAX_BACKUP_BYTES + 16) / 3) * 4 + 2048;

function cryptoProvider(): Crypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Backup encryption requires a secure browser context.');
  }
  return globalThis.crypto;
}

function validatePassphrase(passphrase: string): void {
  if (passphrase.length < 12 || passphrase.length > 1024) {
    throw new Error('Use a backup passphrase between 12 and 1024 characters.');
  }
}

function encode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

function decode(value: unknown): Uint8Array<ArrayBuffer> {
  if (typeof value !== 'string' || value.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
    throw new Error('Invalid encrypted backup.');
  }
  let binary: string;
  try {
    binary = atob(value);
  } catch {
    throw new Error('Invalid encrypted backup.');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, usage: KeyUsage): Promise<CryptoKey> {
  const subtle = cryptoProvider().subtle;
  const material = await subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage],
  );
}

export async function encryptBackup(contents: ArrayBuffer, passphrase: string): Promise<string> {
  validatePassphrase(passphrase);
  if (contents.byteLength > MAX_BACKUP_BYTES) throw new Error('Backup exceeds the 16 MiB export limit.');
  const crypto = cryptoProvider();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, 'encrypt');
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, contents);
  return JSON.stringify({
    format: FORMAT,
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: ITERATIONS,
    salt: encode(salt),
    cipher: 'AES-256-GCM',
    iv: encode(iv),
    ciphertext: encode(new Uint8Array(encrypted)),
  });
}

export async function decryptBackup(archive: string, passphrase: string): Promise<Uint8Array<ArrayBuffer>> {
  validatePassphrase(passphrase);
  if (archive.length > MAX_ENCRYPTED_BACKUP_BYTES) throw new Error('Encrypted backup exceeds the size limit.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(archive);
  } catch {
    throw new Error('Invalid encrypted backup.');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('Invalid encrypted backup.');
  const data = parsed as Record<string, unknown>;
  if (data.format !== FORMAT || data.version !== 1 || data.kdf !== 'PBKDF2-SHA256' ||
      data.iterations !== ITERATIONS || data.cipher !== 'AES-256-GCM') {
    throw new Error('Unsupported or invalid encrypted backup.');
  }
  const salt = decode(data.salt);
  const iv = decode(data.iv);
  const ciphertext = decode(data.ciphertext);
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16 || ciphertext.length > MAX_BACKUP_BYTES + 16) {
    throw new Error('Invalid encrypted backup.');
  }
  const key = await deriveKey(passphrase, salt, 'decrypt');
  try {
    return new Uint8Array(await cryptoProvider().subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext));
  } catch {
    throw new Error('Incorrect passphrase or damaged backup.');
  }
}
