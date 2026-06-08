import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import QuickCrypto from "react-native-quick-crypto";
import { useTheme } from "@/lib/theme";
import { t } from "@/lib/i18n";
import {
  loadSessionToken,
  saveSessionToken,
  loadLinkedEmail,
  loadRsaPrivateKey,
} from "@/lib/session";
import * as api from "@/lib/api";
import { isTwoFactorEnabled } from "@/lib/twoFactorState";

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

export default function TwoFactorApproval() {
  const colors = useTheme();
  const [challenge, setChallenge] = useState<api.TwoFaChallenge | null>(null);
  const [responding, setResponding] = useState(false);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    async function refreshToken(): Promise<string | null> {
      const email = await loadLinkedEmail();
      const privateKeyBase64 = await loadRsaPrivateKey();
      if (!email || !privateKeyBase64) return null;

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
          return result.token;
        }
      } catch (err) {
        console.error("[TwoFactorApproval] refreshToken failed", err);
      }
      return null;
    }

    async function poll() {
      if (!isTwoFactorEnabled()) {
        schedulePoll();
        return;
      }

      try {
        let token = await loadSessionToken();
        if (!token) {
          token = await refreshToken();
          if (!token) {
            schedulePoll();
            return;
          }
        }

        let result: api.GetTwoFaPendingResult;
        try {
          result = await api.getTwoFaPending(token);
        } catch (err: any) {
          if (err?.message?.includes("401")) {
            const newToken = await refreshToken();
            if (!newToken) {
              schedulePoll();
              return;
            }
            result = await api.getTwoFaPending(newToken);
          } else {
            throw err;
          }
        }
        if (!mountedRef.current) return;

        if (result.status === "success" && result.challenges.length > 0) {
          setChallenge(result.challenges[0]);
          return;
        }
      } catch {
        // ignore
      }
      schedulePoll();
    }

    function schedulePoll() {
      if (!mountedRef.current) return;
      pollRef.current = setTimeout(poll, 5000);
    }

    poll();

    return () => {
      mountedRef.current = false;
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, []);

  const handleRespond = async (approved: boolean) => {
    if (!challenge) return;
    setResponding(true);

    try {
      const token = await loadSessionToken();
      if (!token) {
        setResultMessage(t("twofaError"));
        setResponding(false);
        return;
      }

      let signature: string | undefined;
      let payload: string | undefined;

      if (approved) {
        const email = await loadLinkedEmail();
        const privateKeyBase64 = await loadRsaPrivateKey();
        if (email && privateKeyBase64) {
          payload = `${email}.twofa.${challenge.id}`;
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
          signature = arrayBufferToBase64(signatureBuffer as ArrayBuffer);
        }
      }

      const result = await api.respondToTwoFa({
        token,
        challengeId: challenge.id,
        approved,
        signature,
        payload,
      });

      if (!mountedRef.current) return;

      if (result.status === "success") {
        setResultMessage(approved ? t("twofaApproved") : t("twofaDenied"));
      } else if (result.status === "expired") {
        setResultMessage(t("twofaExpired"));
      } else {
        setResultMessage(t("twofaError"));
      }
    } catch {
      if (mountedRef.current) setResultMessage(t("twofaError"));
    } finally {
      if (mountedRef.current) setResponding(false);
    }
  };

  const handleDismiss = () => {
    setChallenge(null);
    setResultMessage(null);
    // Resume polling
    if (pollRef.current) clearTimeout(pollRef.current);
    pollRef.current = setTimeout(async () => {
      const token = await loadSessionToken();
      if (!token || !mountedRef.current) return;
      const result = await api.getTwoFaPending(token);
      if (!mountedRef.current) return;
      if (result.status === "success" && result.challenges.length > 0) {
        setChallenge(result.challenges[0]);
      } else {
        pollRef.current = setTimeout(() => {
          if (mountedRef.current) handleDismiss();
        }, 5000);
      }
    }, 3000);
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  if (!challenge) return null;

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (resultMessage) handleDismiss();
      }}
    >
      <View style={styles.overlay}>
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: colors.primary + "18" },
            ]}
          >
            <Text style={styles.iconText}>🔐</Text>
          </View>

          <Text style={[styles.title, { color: colors.text }]}>
            {t("twofaTitle")}
          </Text>
          <Text style={[styles.message, { color: colors.textMuted }]}>
            {t("twofaMessage")}
          </Text>

          <View
            style={[
              styles.detailBox,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.detail, { color: colors.text }]}>
              {t("twofaFlow", {
                flow: challenge.flow === "backup" ? "Backup" : "Restore",
              })}
            </Text>
            <Text style={[styles.detail, { color: colors.textMuted }]}>
              {t("twofaTime", { time: formatTime(challenge.createdAt) })}
            </Text>
          </View>

          {resultMessage ? (
            <>
              <View
                style={[
                  styles.resultBox,
                  {
                    backgroundColor: colors.successBg,
                    borderColor: colors.successBorder,
                  },
                ]}
              >
                <Text style={[styles.resultText, { color: colors.text }]}>
                  {resultMessage}
                </Text>
              </View>
              <TouchableOpacity
                onPress={handleDismiss}
                activeOpacity={0.7}
                style={[
                  styles.dismissBtn,
                  { backgroundColor: colors.border + "44" },
                ]}
              >
                <Text style={[styles.dismissText, { color: colors.textMuted }]}>
                  {t("close")}
                </Text>
              </TouchableOpacity>
            </>
          ) : responding ? (
            <ActivityIndicator
              color={colors.primary}
              size="large"
              style={{ marginTop: 16 }}
            />
          ) : (
            <View style={styles.actions}>
              <TouchableOpacity
                onPress={() => handleRespond(false)}
                activeOpacity={0.7}
                style={[styles.denyBtn, { borderColor: colors.error }]}
              >
                <Text style={[styles.denyText, { color: colors.error }]}>
                  {t("twofaDeny")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => handleRespond(true)}
                activeOpacity={0.7}
                style={[styles.approveBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.approveText}>{t("twofaApprove")}</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    borderRadius: 24,
    padding: 28,
    alignItems: "center",
    gap: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 12,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  iconText: {
    fontSize: 28,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  message: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
  detailBox: {
    width: "100%",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
    marginTop: 4,
  },
  detail: {
    fontSize: 13,
    textAlign: "center",
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
    width: "100%",
  },
  denyBtn: {
    flex: 1,
    borderWidth: 2,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: "center",
  },
  denyText: {
    fontSize: 14,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  approveBtn: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: "center",
  },
  approveText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  resultBox: {
    width: "100%",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 8,
  },
  resultText: {
    fontSize: 14,
    fontWeight: "500",
    textAlign: "center",
  },
  dismissBtn: {
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 999,
    marginTop: 8,
  },
  dismissText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
