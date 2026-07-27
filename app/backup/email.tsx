import React, { useState } from "react";
import { View, Text, TextInput, StyleSheet, ScrollView } from "react-native";
import { useRouter } from "expo-router";

import GradientButton from "@/components/GradientButton";
import BackButton from "@/components/BackButton";
import PageHeader from "@/components/PageHeader";
import BrandingHeader from "@/components/BrandingHeader";
import OtpInput from "@/components/OtpInput";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useTheme } from "@/lib/theme";
import { t, getLocale } from "@/lib/i18n";
import * as api from "@/lib/api";
import { saveSessionToken } from "@/lib/session";
import { syncPushTokenWithBackend } from "@/lib/push";

export default function BackupEmailScreen() {
  const router = useRouter();
  const colors = useTheme();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);

  const handleSubmit = async (confirmReg = false) => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes("@")) {
      setError(t("emailInvalid"));
      return;
    }
    setError(null);
    setNotFound(false);
    setSending(true);
    try {
      const result = await api.requestBackupVerification(trimmed, getLocale(), confirmReg || undefined);
      if (result.status === "sent") {
        setSent(true);
      } else if (result.status === "not_found") {
        setNotFound(true);
      } else if (result.status === "invalid") {
        setError(t("emailInvalid"));
      } else if (result.status === "send_failed") {
        setError(t("backupEmailSendFailed"));
      } else {
        setError(t("emailError"));
      }
    } catch {
      setError(t("emailError"));
    } finally {
      setSending(false);
    }
  };

  const handleOtpComplete = async (code: string) => {
    setOtpError(null);
    setVerifying(true);
    try {
      const result = await api.verifyOtp(email.trim().toLowerCase(), code, "backup");
      if (result.status === "success") {
        await saveSessionToken(result.token);
        syncPushTokenWithBackend(result.token, { forceIfNotSent: true }).catch(
          (err) =>
            console.error("[backup/email] syncPushTokenWithBackend failed", err),
        );
        router.replace("/backup/upload");
      } else {
        setOtpError(t("otpInvalid"));
      }
    } catch {
      setOtpError(t("emailError"));
    } finally {
      setVerifying(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <BrandingHeader />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <PageHeader
          title={t("backupEmailTitle")}
          subtitle={t("backupEmailDescription")}
        />

        <View style={styles.form}>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder={t("emailPlaceholder")}
            placeholderTextColor={colors.textLight}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, { borderColor: colors.primary, color: colors.text }]}
            editable={!sent}
          />

          {error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}

          {notFound && (
            <View style={[styles.registerCard, { borderColor: colors.primary + "66", backgroundColor: colors.primary + "08" }]}>
              <Text style={[styles.registerTitle, { color: colors.text }]}>{t("emailNotFound")}</Text>
              <Text style={[styles.registerHint, { color: colors.textMuted }]}>{t("emailNotFoundRegisterHint")}</Text>
              <GradientButton
                title={sending ? t("checking") : t("emailNotFoundRegisterButton")}
                onPress={() => handleSubmit(true)}
                loading={sending}
              />
            </View>
          )}

          {!sent && !notFound && (
            <View style={styles.actions}>
              <BackButton />
              <GradientButton
                title={sending ? t("checking") : t("submit")}
                onPress={() => handleSubmit()}
                loading={sending}
                disabled={!email.trim()}
              />
            </View>
          )}

          {sent && (
            <View style={styles.otpSection}>
              <Text style={[styles.successText, { color: colors.success }]}>{t("backupEmailSent")}</Text>
              <Text style={[styles.otpPrompt, { color: colors.textMuted }]}>{t("otpPrompt")}</Text>
              <OtpInput onComplete={handleOtpComplete} />
              {otpError && <Text style={[styles.error, { color: colors.error }]}>{otpError}</Text>}
              {verifying && (
                <LoadingSpinner size={32} />
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 24,
    paddingTop: 40,
  },
  form: {
    gap: 16,
  },
  input: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderWidth: 2,
    borderRadius: 999,
    fontSize: 16,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    marginTop: 8,
  },
  error: {
    fontWeight: "600",
    textAlign: "center",
    fontSize: 14,
  },
  registerCard: {
    borderWidth: 2,
    borderRadius: 16,
    padding: 20,
    alignItems: "center",
    gap: 12,
  },
  registerTitle: {
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
  },
  registerHint: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
  otpSection: {
    alignItems: "center",
    gap: 16,
    marginTop: 16,
  },
  successText: {
    fontWeight: "600",
    textAlign: "center",
    fontSize: 14,
  },
  otpPrompt: {
    fontSize: 14,
    textAlign: "center",
  },
});
