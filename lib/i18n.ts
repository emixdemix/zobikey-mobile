import AsyncStorage from "@react-native-async-storage/async-storage";
import en from "./messages/en.json";
import de from "./messages/de.json";
import it from "./messages/it.json";

export type TranslationKey = keyof typeof en;

const messages: Record<string, Record<string, string>> = { en, de, it };

export const SUPPORTED_LOCALES = ["en", "de", "it"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

const LOCALE_STORAGE_KEY = "zobiki_locale";

let currentLocale: SupportedLocale = "en";
let listeners: Array<() => void> = [];

export function setLocale(locale: SupportedLocale) {
  currentLocale = locale;
  AsyncStorage.setItem(LOCALE_STORAGE_KEY, locale);
  listeners.forEach((fn) => fn());
}

export function getLocale(): SupportedLocale {
  return currentLocale;
}

export async function loadLocale(): Promise<SupportedLocale> {
  const stored = await AsyncStorage.getItem(LOCALE_STORAGE_KEY);
  if (stored && (SUPPORTED_LOCALES as readonly string[]).includes(stored)) {
    currentLocale = stored as SupportedLocale;
  }
  return currentLocale;
}

export function onLocaleChange(fn: () => void): () => void {
  listeners.push(fn);
  return () => {
    listeners = listeners.filter((l) => l !== fn);
  };
}

export function t(key: string, params?: Record<string, string | number>): string {
  const msg = messages[currentLocale]?.[key] || messages.en?.[key] || key;
  if (!params) return msg;
  return msg.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? `{${k}}`));
}
