const API_BASE = process.env.EXPO_PUBLIC_API_URL!;

type RequestOptions = {
  method?: string;
  body?: unknown;
  token?: string | null;
};

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (opts.token) {
    headers["Authorization"] = `Bearer ${opts.token}`;
  }

  const url = `${API_BASE}${path}`;
  const res = await fetch(url, {
    method: opts.method || "POST",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });

  if (!res.ok) {
    throw new Error(`API error: ${res.status}`);
  }

  return res.json();
}

// Auth
export type CheckEmailResult =
  | { status: "sent"; email: string }
  | { status: "not_found"; email: string }
  | { status: "no_keys"; email: string }
  | { status: "invalid" }
  | { status: "send_failed"; email: string }
  | { status: "error" };

export async function requestBackupVerification(
  email: string,
  locale: string,
  confirmRegister?: boolean,
): Promise<CheckEmailResult> {
  return request("/api/mobile/backup/request-verification", {
    body: { email, locale, confirmRegister },
  });
}

export async function checkEmail(
  email: string,
  locale: string,
): Promise<CheckEmailResult> {
  return request("/api/mobile/restore/check-email", {
    body: { email, locale },
  });
}

export type VerifyOtpResult =
  | { status: "success"; token: string }
  | { status: "invalid" }
  | { status: "error" };

export async function verifyOtp(
  email: string,
  code: string,
  flow: "backup" | "restore",
): Promise<VerifyOtpResult> {
  return request("/api/mobile/verify-otp", {
    body: { email, code, flow },
  });
}

export async function validateSession(
  token: string,
): Promise<{ valid: boolean; email?: string }> {
  return request("/api/mobile/validate-session", {
    body: { token },
  });
}

export async function logout(token: string): Promise<void> {
  await request("/api/mobile/logout", { body: { token } });
}

// Backup

export type RegisterImageResult =
  | { status: "success" }
  | { status: "invalid" }
  | { status: "unauthorized" }
  | { status: "plan_limit" }
  | { status: "error" };

export async function registerImage(payload: {
  token: string;
  imageHash: string;
  imageOffsets: number[];
  name: string;
}): Promise<RegisterImageResult> {
  return request("/api/mobile/backup/register-image", { body: payload });
}

export type GetImageDetailsResult =
  | { status: "found"; name: string; offsets: number[] }
  | { status: "not_found" }
  | { status: "unauthorized" }
  | { status: "error" };

export async function getImageDetails(
  token: string,
  imageHash: string,
): Promise<GetImageDetailsResult> {
  return request("/api/mobile/backup/image-details", {
    body: { token, imageHash },
  });
}

export type KeyType =
  | "hex"
  | "seed12"
  | "seed24"
  | "text"
  | "qrcode"
  | "document";

export type StoreKeyResult =
  | { status: "success"; name: string }
  | { status: "invalid" }
  | { status: "unauthorized" }
  | { status: "image_not_registered" }
  | { status: "plan_limit" }
  | { status: "error" };

export async function storeKey(payload: {
  token: string;
  name: string;
  encryptedValue: number[];
  imageHash: string;
  type: KeyType;
}): Promise<StoreKeyResult> {
  return request("/api/mobile/backup/store-key", { body: payload });
}

export type Plan = "basic" | "intermediate" | "unlimited";

export type GetBackupQuotaResult =
  | { status: "success"; plan: Plan; imagesCount: number; keysCount: number }
  | { status: "unauthorized" }
  | { status: "error" };

export async function getBackupQuota(
  token: string,
): Promise<GetBackupQuotaResult> {
  return request("/api/mobile/backup/quota", { body: { token } });
}

export type CustomerImageSummary = {
  hash: string;
  name: string;
  keysCount: number;
  registeredAt: string | null;
};

export type GetCustomerImagesResult =
  | { status: "success"; images: CustomerImageSummary[] }
  | { status: "unauthorized" }
  | { status: "error" };

export async function getCustomerImages(
  token: string,
): Promise<GetCustomerImagesResult> {
  return request("/api/mobile/backup/images", { body: { token } });
}

export type DeleteImageResult =
  | { status: "success" }
  | { status: "not_found" }
  | { status: "unauthorized" }
  | { status: "error" };

export async function deleteImage(
  token: string,
  imageHash: string,
): Promise<DeleteImageResult> {
  return request("/api/mobile/backup/delete-image", {
    body: { token, imageHash },
  });
}

export type CustomerKeyGroup = {
  imageHash: string;
  imageName: string;
  keys: Array<{
    name: string;
    type: KeyType | null;
    createdAt: string | null;
  }>;
};

export type GetCustomerKeysResult =
  | { status: "success"; groups: CustomerKeyGroup[]; totalKeys: number }
  | { status: "unauthorized" }
  | { status: "error" };

export async function getCustomerKeys(
  token: string,
): Promise<GetCustomerKeysResult> {
  return request("/api/mobile/backup/keys", { body: { token } });
}

export type GetCustomerPlanResult =
  | {
      status: "success";
      plan: Plan;
      email: string;
      deviceConnected: boolean;
      twoFactorEnabled: boolean;
      locale: string | null;
      hasPushToken?: boolean;
    }
  | { status: "unauthorized" }
  | { status: "error" };

export async function getCustomerPlan(
  token: string,
): Promise<GetCustomerPlanResult> {
  return request("/api/mobile/customer/plan", { body: { token } });
}

export type SetLocaleResult =
  | { status: "success"; locale: string }
  | { status: "unauthorized" }
  | { status: "error" };

export async function setCustomerLocale(
  token: string,
  locale: string,
): Promise<SetLocaleResult> {
  return request("/api/mobile/set-locale", { body: { token, locale } });
}

export type ToggleTwoFaResult =
  | { status: "success"; enabled: boolean }
  | { status: "no_device" }
  | { status: "unauthorized" }
  | { status: "error" };

export async function toggleTwoFa(
  token: string,
  enable: boolean,
): Promise<ToggleTwoFaResult> {
  return request("/api/mobile/twofa-toggle", { body: { token, enable } });
}

// Restore
export type CheckRestoreReadyResult =
  | { status: "ready" }
  | { status: "no_keys" }
  | { status: "invalid" }
  | { status: "error" };

export async function checkRestoreReady(
  token: string,
): Promise<CheckRestoreReadyResult> {
  return request("/api/mobile/restore/check-ready", { body: { token } });
}

export type RestoreKey = {
  name: string;
  type: KeyType | null;
  encryptedValue: number[];
  createdAt: string | null;
};

export type GetKeysByImageHashResult =
  | { status: "success"; offsets: number[]; keys: RestoreKey[] }
  | { status: "no_image" }
  | { status: "unauthorized" }
  | { status: "error" };

export async function getKeysByImageHash(
  token: string,
  imageHash: string,
): Promise<GetKeysByImageHashResult> {
  return request("/api/mobile/restore/keys-by-image", {
    body: { token, imageHash },
  });
}

export type UpdateKeyResult =
  | { status: "success"; name: string }
  | { status: "invalid" }
  | { status: "unauthorized" }
  | { status: "not_found" }
  | { status: "error" };

export async function updateKey(payload: {
  token: string;
  imageHash: string;
  createdAt: string;
  name: string;
  encryptedValue: number[];
}): Promise<UpdateKeyResult> {
  return request("/api/mobile/restore/update-key", { body: payload });
}

export type DeleteKeyResult =
  | { status: "success" }
  | { status: "invalid" }
  | { status: "unauthorized" }
  | { status: "not_found" }
  | { status: "error" };

export async function deleteKey(payload: {
  token: string;
  imageHash: string;
  createdAt: string;
}): Promise<DeleteKeyResult> {
  return request("/api/mobile/restore/delete-key", { body: payload });
}

export type LoginMobileResult =
  | { status: "success"; token: string }
  | { status: "unauthorized" }
  | { status: "error" };

export async function loginMobile(payload: {
  email: string;
  signature: string;
  payload: string;
}): Promise<LoginMobileResult> {
  return request("/api/loginmobile", { body: payload });
}

export type VerifyMobileResult =
  | { status: "success"; email: string }
  | { status: "unauthorized" }
  | { status: "error" };

export async function verifyMobile(payload: {
  token: string;
  mobilePublicKey: string;
  qrCode: { publicKey: string; token: string; signature: string };
}): Promise<VerifyMobileResult> {
  return request("/api/verifymobile", { body: payload });
}

export type GetUpgradeNonceResult =
  | { status: "success"; nonce: string }
  | { status: "unauthorized" }
  | { status: "error" };

export async function getUpgradeNonce(
  token: string,
): Promise<GetUpgradeNonceResult> {
  return request("/api/mobile/upgrade-nonce", { body: { token } });
}

export type RegisterPushTokenResult =
  | { status: "success" }
  | { status: "unauthorized" }
  | { status: "error" };

export async function registerPushToken(
  token: string,
  pushToken: string,
  platform: "ios" | "android",
): Promise<RegisterPushTokenResult> {
  return request("/api/mobile/register-push-token", {
    body: { token, pushToken, platform },
  });
}

export type UnregisterPushTokenResult =
  | { status: "success" }
  | { status: "unauthorized" }
  | { status: "error" };

export async function unregisterPushToken(
  token: string,
): Promise<UnregisterPushTokenResult> {
  return request("/api/mobile/unregister-push-token", {
    body: { token },
  });
}

export type DisconnectDeviceResult =
  | { status: "success" }
  | { status: "unauthorized" }
  | { status: "error" };

export async function disconnectDevice(
  token: string,
): Promise<DisconnectDeviceResult> {
  return request("/api/mobile/disconnect-device", { body: { token } });
}

// Two-Factor Authentication
export type TwoFaChallenge = {
  id: string;
  flow: string;
  createdAt: string;
};

export type GetTwoFaPendingResult =
  | { status: "success"; challenges: TwoFaChallenge[] }
  | { status: "unauthorized" }
  | { status: "error" };

export async function getTwoFaPending(
  token: string,
): Promise<GetTwoFaPendingResult> {
  return request("/api/mobile/twofa-pending", { body: { token } });
}

export type TwoFaRespondResult =
  | { status: "success"; decision: string }
  | { status: "not_found" }
  | { status: "expired" }
  | { status: "unauthorized" }
  | { status: "error" };

export async function respondToTwoFa(payload: {
  token: string;
  challengeId: string;
  approved: boolean;
  signature?: string;
  payload?: string;
}): Promise<TwoFaRespondResult> {
  return request("/api/mobile/twofa-respond", { body: payload });
}
