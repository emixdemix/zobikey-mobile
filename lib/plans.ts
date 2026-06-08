export const PLANS = ["basic", "intermediate", "unlimited"] as const;
export type Plan = (typeof PLANS)[number];

type AllowedKeyType =
  | "hex"
  | "seed12"
  | "seed24"
  | "text"
  | "qrcode"
  | "document";

export const PLAN_LIMITS: Record<
  Plan,
  {
    maxImages: number;
    maxKeys: number;
    allowedKeyTypes: readonly AllowedKeyType[];
  }
> = {
  basic: {
    maxImages: 1,
    maxKeys: 1,
    allowedKeyTypes: ["hex", "text"],
  },
  intermediate: {
    maxImages: 2,
    maxKeys: 10,
    allowedKeyTypes: ["hex", "seed12", "seed24", "text"],
  },
  unlimited: {
    maxImages: Infinity,
    maxKeys: Infinity,
    allowedKeyTypes: ["hex", "seed12", "seed24", "text", "qrcode", "document"],
  },
};

export function isKeyTypeAllowed(plan: Plan, type: AllowedKeyType): boolean {
  return PLAN_LIMITS[plan].allowedKeyTypes.includes(type);
}

export function canRegisterAnotherImage(
  plan: Plan,
  currentImageCount: number
): boolean {
  return currentImageCount < PLAN_LIMITS[plan].maxImages;
}

export function canStoreAnotherKey(
  plan: Plan,
  currentKeyCount: number
): boolean {
  return currentKeyCount < PLAN_LIMITS[plan].maxKeys;
}

export const KEY_TYPE_MAX_BYTES: Record<AllowedKeyType, number> = {
  hex: 256,
  text: 256,
  seed12: 12 * 12 + 11,
  seed24: 24 * 12 + 23,
  qrcode: 2048,
  document: 100 * 1024,
};

export const SEED_WORD_MAX_CHARS = 12;
