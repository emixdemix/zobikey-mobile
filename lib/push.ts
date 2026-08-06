import { PermissionsAndroid, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import {
  AuthorizationStatus,
  deleteToken as deleteTokenModular,
  getMessaging,
  getToken,
  hasPermission as hasPermissionModular,
  onTokenRefresh as onTokenRefreshModular,
  registerDeviceForRemoteMessages as registerDeviceForRemoteMessagesModular,
  requestPermission as requestPermissionModular,
} from "@react-native-firebase/messaging";

import * as api from "./api";

const PERMISSION_ASKED_KEY = "zobiki_push_permission_asked";
const PERMISSION_STATUS_KEY = "zobiki_push_permission";
const TOKEN_LAST_SENT_KEY = "zobiki_push_token_last_sent";

type PermissionStatus = "granted" | "denied" | "unknown";

export async function hasAskedForPushPermission(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(PERMISSION_ASKED_KEY)) === "1";
  } catch {
    return false;
  }
}

export async function markPushPermissionAsked(granted: boolean): Promise<void> {
  await SecureStore.setItemAsync(PERMISSION_ASKED_KEY, "1");
  await SecureStore.setItemAsync(
    PERMISSION_STATUS_KEY,
    granted ? "granted" : "denied",
  );
}

export async function getPushPermissionStatus(): Promise<PermissionStatus> {
  try {
    const stored = await SecureStore.getItemAsync(PERMISSION_STATUS_KEY);
    if (stored === "granted" || stored === "denied") return stored;
    return "unknown";
  } catch {
    return "unknown";
  }
}

export async function getOsPushPermissionStatus(): Promise<PermissionStatus> {
  try {
    if (Platform.OS === "android") {
      if (typeof Platform.Version === "number" && Platform.Version >= 33) {
        const granted = await PermissionsAndroid.check(
          "android.permission.POST_NOTIFICATIONS" as any,
        );
        return granted ? "granted" : "denied";
      }
      return "granted";
    }
    const status = await hasPermissionModular(getMessaging());
    if (
      status === AuthorizationStatus.AUTHORIZED ||
      status === AuthorizationStatus.PROVISIONAL ||
      status === AuthorizationStatus.EPHEMERAL
    ) {
      return "granted";
    }
    if (status === AuthorizationStatus.DENIED) return "denied";
    return "unknown";
  } catch {
    return "unknown";
  }
}

export async function requestPushPermission(): Promise<boolean> {
  try {
    if (Platform.OS === "android") {
      if (typeof Platform.Version === "number" && Platform.Version >= 33) {
        const result = await PermissionsAndroid.request(
          "android.permission.POST_NOTIFICATIONS" as any,
        );
        return result === PermissionsAndroid.RESULTS.GRANTED;
      }
      return true;
    }

    const status = await requestPermissionModular(getMessaging());
    return (
      status === AuthorizationStatus.AUTHORIZED ||
      status === AuthorizationStatus.PROVISIONAL ||
      status === AuthorizationStatus.EPHEMERAL
    );
  } catch (err) {
    console.error("[push] requestPushPermission failed", err);
    return false;
  }
}

async function ensureRegisteredForRemoteMessages(): Promise<void> {
  if (Platform.OS !== "ios") return;
  try {
    await registerDeviceForRemoteMessagesModular(getMessaging());
  } catch (err) {
    console.error("[push] registerDeviceForRemoteMessages failed", err);
  }
}

export async function requestAndRegisterPushToken(): Promise<{
  granted: boolean;
  token: string | null;
}> {
  const granted = await requestPushPermission();
  if (!granted) return { granted: false, token: null };
  try {
    await ensureRegisteredForRemoteMessages();
    const token = await getToken(getMessaging());
    return { granted: true, token: token || null };
  } catch (err) {
    console.error("[push] getToken failed", err);
    return { granted: true, token: null };
  }
}

export async function syncPushTokenWithBackend(
  sessionToken: string,
  opts?: { forceIfNotSent?: boolean },
): Promise<void> {
  try {
    const status = await getPushPermissionStatus();
    if (status !== "granted") return;

    await ensureRegisteredForRemoteMessages();
    const fcmToken = await getToken(getMessaging());
    if (!fcmToken) return;

    if (!opts?.forceIfNotSent) {
      const lastSent = await SecureStore.getItemAsync(TOKEN_LAST_SENT_KEY);
      if (lastSent === fcmToken) return;
    }

    const platform: "ios" | "android" = Platform.OS === "ios" ? "ios" : "android";
    const result = await api.registerPushToken(sessionToken, fcmToken, platform);
    if (result.status === "success") {
      await SecureStore.setItemAsync(TOKEN_LAST_SENT_KEY, fcmToken);
    }
  } catch (err) {
    console.error("[push] syncPushTokenWithBackend failed", err);
  }
}

export async function disablePushNotifications(
  sessionToken: string,
): Promise<void> {
  try {
    await api.unregisterPushToken(sessionToken);
  } catch (err) {
    console.error("[push] unregisterPushToken failed", err);
  }
  try {
    await deleteTokenModular(getMessaging());
  } catch (err) {
    console.error("[push] deleteToken failed", err);
  }
  await SecureStore.deleteItemAsync(TOKEN_LAST_SENT_KEY);
  await SecureStore.setItemAsync(PERMISSION_STATUS_KEY, "denied");
}

export function subscribeToTokenRefresh(
  getSessionToken: () => Promise<string | null>,
): () => void {
  return onTokenRefreshModular(getMessaging(), async (newToken) => {
    try {
      const sessionToken = await getSessionToken();
      if (!sessionToken) return;
      const platform: "ios" | "android" =
        Platform.OS === "ios" ? "ios" : "android";
      const result = await api.registerPushToken(
        sessionToken,
        newToken,
        platform,
      );
      if (result.status === "success") {
        await SecureStore.setItemAsync(TOKEN_LAST_SENT_KEY, newToken);
      }
    } catch (err) {
      console.error("[push] onTokenRefresh handler failed", err);
    }
  });
}
