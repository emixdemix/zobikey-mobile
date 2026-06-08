import React, { useEffect } from "react";
import { View, Text, StyleSheet } from "react-native";
import { useRouter } from "expo-router";

import QuickCrypto from "react-native-quick-crypto";
import GradientButton from "@/components/GradientButton";
import PageHeader from "@/components/PageHeader";
import BrandingHeader from "@/components/BrandingHeader";
import { useTheme } from "@/lib/theme";
import { t } from "@/lib/i18n";
import {
  loadLinkedEmail,
  loadRsaPrivateKey,
  saveSessionToken,
} from "@/lib/session";
import * as api from "@/lib/api";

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

export default function UpgradeSuccessScreen() {
  const router = useRouter();
  const colors = useTheme();

  useEffect(() => {
    (async () => {
      const email = await loadLinkedEmail();
      const privateKeyBase64 = await loadRsaPrivateKey();
      if (!email || !privateKeyBase64) return;

      try {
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
        }
      } catch (err) {
        console.error("[upgradesuccess] token refresh failed", err);
      }
    })();
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <BrandingHeader />
      <View style={styles.content}>
        <PageHeader
          title={t("upgradeSuccessTitle")}
          subtitle={t("upgradeSuccessMessage")}
          subtitleColor={colors.success}
        />
        <GradientButton
          title={t("upgradeSuccessButton")}
          onPress={() => router.replace("/")}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
});
