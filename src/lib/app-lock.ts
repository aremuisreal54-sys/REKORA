/**
 * Lightweight, device-local screen lock. It stops a casual borrower from
 * opening records; it is a deterrent, not encryption. Anyone with the device
 * and browser tools could clear site data, so it must never be presented as a
 * security vault. See docs/PRIVACY-AND-RETENTION.md.
 */

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 6;
export const RECOVERY_CODE_LENGTH = 6;
export const LOCK_AFTER_HIDDEN_MS = 60_000;
export const APP_LOCK_CHANGE_EVENT = "rekora:applock-change";

const KEYS = {
  enabled: "rekora.appLock.enabled",
  pinHash: "rekora.appLock.pinHash",
  pinSalt: "rekora.appLock.pinSalt",
  recoveryHash: "rekora.appLock.recoveryHash",
  recoverySalt: "rekora.appLock.recoverySalt",
  unlocked: "rekora.appLock.unlocked",
  lastHiddenAt: "rekora.appLock.lastHiddenAt",
} as const;

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const encoder = new TextEncoder();

function local(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function session(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function read(store: Storage | null, key: string): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(store: Storage | null, key: string, value: string): void {
  try {
    store?.setItem(key, value);
  } catch {
    // Private browsing / storage disabled: lock simply won't persist.
  }
}

function remove(store: Storage | null, key: string): void {
  try {
    store?.removeItem(key);
  } catch {
    // Ignore storage failures.
  }
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256(value: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("This browser cannot secure an app lock.");
  }
  return toHex(await subtle.digest("SHA-256", encoder.encode(value)));
}

function createSalt(): string {
  const cryptoObject = globalThis.crypto;
  if (cryptoObject?.getRandomValues) {
    const bytes = new Uint8Array(16);
    cryptoObject.getRandomValues(bytes);
    return toHex(bytes.buffer);
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function isValidPinFormat(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_MIN_LENGTH},${PIN_MAX_LENGTH}}$`).test(pin);
}

export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, RECOVERY_CODE_LENGTH);
}

export function isValidRecoveryCodeFormat(code: string): boolean {
  return new RegExp(`^[A-Z0-9]{${RECOVERY_CODE_LENGTH}}$`).test(code);
}

function generateRecoveryCode(): string {
  const cryptoObject = globalThis.crypto;
  const bytes = new Uint8Array(RECOVERY_CODE_LENGTH);
  if (cryptoObject?.getRandomValues) {
    cryptoObject.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((byte) => RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length] ?? "A")
    .join("");
}

/** Returns the one-time recovery code. Store it somewhere safe offline. */
export async function enableAppLock(pin: string): Promise<string> {
  if (!isValidPinFormat(pin)) {
    throw new Error("PIN must be 4 to 6 digits.");
  }

  const store = local();
  if (!store) {
    throw new Error("This browser cannot save an app lock.");
  }

  const pinSalt = createSalt();
  const recoverySalt = createSalt();
  const recoveryCode = generateRecoveryCode();

  const [pinHash, recoveryHash] = await Promise.all([
    sha256(`${pinSalt}:${pin}`),
    sha256(`${recoverySalt}:${recoveryCode}`),
  ]);

  write(store, KEYS.pinSalt, pinSalt);
  write(store, KEYS.pinHash, pinHash);
  write(store, KEYS.recoverySalt, recoverySalt);
  write(store, KEYS.recoveryHash, recoveryHash);
  write(store, KEYS.enabled, "1");
  markUnlocked();

  notifyAppLockChanged();
  return recoveryCode;
}

export async function verifyPin(pin: string): Promise<boolean> {
  const store = local();
  if (!store || !isAppLockEnabled()) return false;
  const salt = read(store, KEYS.pinSalt);
  const expected = read(store, KEYS.pinHash);
  if (!salt || !expected) return false;
  return (await sha256(`${salt}:${pin}`)) === expected;
}

export async function verifyRecoveryCode(input: string): Promise<boolean> {
  const store = local();
  if (!store || !isAppLockEnabled()) return false;
  const salt = read(store, KEYS.recoverySalt);
  const expected = read(store, KEYS.recoveryHash);
  if (!salt || !expected) return false;
  return (await sha256(`${salt}:${normalizeRecoveryCode(input)}`)) === expected;
}

export function disableAppLock(): void {
  const store = local();
  if (!store) return;
  for (const key of [
    KEYS.enabled,
    KEYS.pinHash,
    KEYS.pinSalt,
    KEYS.recoveryHash,
    KEYS.recoverySalt,
  ]) {
    remove(store, key);
  }
  markUnlocked();
  notifyAppLockChanged();
}

export function isAppLockEnabled(): boolean {
  return read(local(), KEYS.enabled) === "1";
}

export function markUnlocked(): void {
  write(session(), KEYS.unlocked, "1");
  remove(session(), KEYS.lastHiddenAt);
}

export function hasUnlockedSession(): boolean {
  return read(session(), KEYS.unlocked) === "1";
}

export function clearUnlockedSession(): void {
  remove(session(), KEYS.unlocked);
  remove(session(), KEYS.lastHiddenAt);
}

export function markAppHidden(): void {
  write(session(), KEYS.lastHiddenAt, String(Date.now()));
}

export function shouldLockOnResume(): boolean {
  if (!hasUnlockedSession()) return true;
  const hiddenAt = Number(read(session(), KEYS.lastHiddenAt) ?? "0");
  if (!hiddenAt) return false;
  return Date.now() - hiddenAt >= LOCK_AFTER_HIDDEN_MS;
}

export function notifyAppLockChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(APP_LOCK_CHANGE_EVENT));
}
