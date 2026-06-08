import * as SecureStore from "expo-secure-store";
import QuickCrypto from "react-native-quick-crypto";
import * as api from "./api";

const SESSION_KEY = "zobiki_session_token";
const RESTORE_IMAGE_KEY = "zobiki_restore_image";
const RSA_PRIVATE_KEY = "zobiki_rsa_private_key";
const RSA_PUBLIC_KEY = "zobiki_rsa_public_key";
const LINKED_EMAIL_KEY = "zobiki_linked_email";

export async function saveSessionToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(SESSION_KEY, token);
}

export async function loadSessionToken(): Promise<string | null> {
  return SecureStore.getItemAsync(SESSION_KEY);
}

export async function clearSessionToken(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_KEY);
}

export type BackupImageSnapshot = {
  hash: string;
  offsets: number[];
  capturedRGBAs: number[];
  name?: string;
  thumbnailUri?: string;
};

let backupImageMemory: BackupImageSnapshot | null = null;

export async function saveBackupImage(
  snapshot: BackupImageSnapshot
): Promise<void> {
  backupImageMemory = snapshot;
}

export async function getBackupImage(): Promise<BackupImageSnapshot | null> {
  return backupImageMemory;
}

export async function clearBackupImage(): Promise<void> {
  backupImageMemory = null;
}

export type RestoreImageSnapshot = {
  hash: string;
  offsets?: number[];
  capturedRGBAs?: number[];
  name?: string;
  thumbnailUri?: string;
};

export async function saveRestoreImage(
  snapshot: RestoreImageSnapshot
): Promise<void> {
  await SecureStore.setItemAsync(RESTORE_IMAGE_KEY, JSON.stringify(snapshot));
}

export async function getRestoreImage(): Promise<RestoreImageSnapshot | null> {
  const raw = await SecureStore.getItemAsync(RESTORE_IMAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as RestoreImageSnapshot;
    if (!parsed?.hash) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function clearRestoreImage(): Promise<void> {
  await SecureStore.deleteItemAsync(RESTORE_IMAGE_KEY);
}

export async function saveRsaKeyPair(publicKeyBase64: string, privateKeyBase64: string): Promise<void> {
  await SecureStore.setItemAsync(RSA_PUBLIC_KEY, publicKeyBase64);
  await SecureStore.setItemAsync(RSA_PRIVATE_KEY, privateKeyBase64);
}

export async function loadRsaPublicKey(): Promise<string | null> {
  return SecureStore.getItemAsync(RSA_PUBLIC_KEY);
}

export async function loadRsaPrivateKey(): Promise<string | null> {
  return SecureStore.getItemAsync(RSA_PRIVATE_KEY);
}

export async function saveLinkedEmail(email: string): Promise<void> {
  await SecureStore.setItemAsync(LINKED_EMAIL_KEY, email);
  await SecureStore.setItemAsync(LINKED_EMAIL_KEY + "_at", new Date().toISOString());
}

export async function loadLinkedEmail(): Promise<string | null> {
  return SecureStore.getItemAsync(LINKED_EMAIL_KEY);
}

export async function loadLinkedAt(): Promise<string | null> {
  return SecureStore.getItemAsync(LINKED_EMAIL_KEY + "_at");
}

export async function clearRsaKeyPair(): Promise<void> {
  await SecureStore.deleteItemAsync(RSA_PUBLIC_KEY);
  await SecureStore.deleteItemAsync(RSA_PRIVATE_KEY);
}

export async function clearLinkedEmail(): Promise<void> {
  await SecureStore.deleteItemAsync(LINKED_EMAIL_KEY);
  await SecureStore.deleteItemAsync(LINKED_EMAIL_KEY + "_at");
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const lookup = new Uint8Array(128);
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;

  let padding = 0;
  if (base64.endsWith("==")) padding = 2;
  else if (base64.endsWith("=")) padding = 1;

  const byteLength = (base64.length * 3) / 4 - padding;
  const result = new Uint8Array(byteLength);
  let j = 0;

  for (let i = 0; i < base64.length; i += 4) {
    const a = lookup[base64.charCodeAt(i)];
    const b = lookup[base64.charCodeAt(i + 1)];
    const c = lookup[base64.charCodeAt(i + 2)];
    const d = lookup[base64.charCodeAt(i + 3)];
    result[j++] = (a << 2) | (b >> 4);
    if (j < byteLength) result[j++] = ((b & 15) << 4) | (c >> 2);
    if (j < byteLength) result[j++] = ((c & 3) << 6) | d;
  }
  return result.buffer;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let result = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    result += chars[b0 >> 2];
    result += chars[((b0 & 3) << 4) | (b1 >> 4)];
    result += i + 1 < bytes.length ? chars[((b1 & 15) << 2) | (b2 >> 6)] : "=";
    result += i + 2 < bytes.length ? chars[b2 & 63] : "=";
  }
  return result;
}

let inFlightAutoLogin: Promise<string | null> | null = null;

// Returns a valid session token, performing the RSA-PSS challenge auto-login
// against the linked email if no token is currently stored. Multiple callers
// racing for a session share the same in-flight promise so we only sign /
// round-trip once per cold start.
export async function ensureSessionToken(): Promise<string | null> {
  const existing = await loadSessionToken();
  if (existing) return existing;

  if (inFlightAutoLogin) return inFlightAutoLogin;

  inFlightAutoLogin = (async () => {
    try {
      const email = await loadLinkedEmail();
      const privateKeyBase64 = await loadRsaPrivateKey();
      if (!email || !privateKeyBase64) return null;

      const payload = `${email}.${Date.now()}`;
      const privateKey = await QuickCrypto.subtle.importKey(
        "pkcs8",
        base64ToArrayBuffer(privateKeyBase64),
        { name: "RSA-PSS", hash: "SHA-256" },
        false,
        ["sign"],
      );
      const signatureBuffer = await QuickCrypto.subtle.sign(
        { name: "RSA-PSS", saltLength: 32 },
        privateKey as any,
        new TextEncoder().encode(payload),
      );
      const signature = arrayBufferToBase64(signatureBuffer as ArrayBuffer);

      const result = await api.loginMobile({ email, signature, payload });
      if (result.status === "success") {
        await saveSessionToken(result.token);
        return result.token;
      }
      return null;
    } catch (err) {
      console.error("[ensureSessionToken] auto-login failed", err);
      return null;
    } finally {
      inFlightAutoLogin = null;
    }
  })();

  return inFlightAutoLogin;
}
