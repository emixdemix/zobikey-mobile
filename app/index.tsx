import React, { useEffect } from "react";
import { View, Text, StyleSheet, Linking } from "react-native";
import PageHeader from "@/components/PageHeader";
import BrandingHeader from "@/components/BrandingHeader";
import { useTheme } from "@/lib/theme";
import { t, setLocale, SUPPORTED_LOCALES, type SupportedLocale } from "@/lib/i18n";
import { ensureSessionToken } from "@/lib/session";
import * as api from "@/lib/api";
import { setTwoFactorEnabled } from "@/lib/twoFactorState";
import { syncPushTokenWithBackend } from "@/lib/push";

export default function HomeScreen() {
  const colors = useTheme();

  useEffect(() => {
    ensureSessionToken().then((token) => {
      if (!token) return;
      api.getCustomerPlan(token).then((res) => {
        if (res.status === "success") {
          setTwoFactorEnabled(res.twoFactorEnabled);
          if (res.locale && (SUPPORTED_LOCALES as readonly string[]).includes(res.locale)) {
            setLocale(res.locale as SupportedLocale);
          }
          if (!res.hasPushToken) {
            syncPushTokenWithBackend(token).catch((err) =>
              console.error("[home] syncPushTokenWithBackend failed", err),
            );
          }
        }
      });
    });
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <BrandingHeader />
      <View style={styles.content}>
        <PageHeader title={t("heading")} subtitle={t("description")} />
        <Text style={[styles.hint, { color: colors.textMuted }]}>{t("homeHint")}</Text>

        <Text
          style={[styles.link, { color: colors.primary }]}
          onPress={() => Linking.openURL("https://zobiki.com")}
        >
          {t("homeLearnMore")}
        </Text>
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
  hint: {
    fontSize: 16,
    textAlign: "center",
    marginBottom: 40,
    lineHeight: 24,
  },
  link: {
    marginTop: 40,
    fontSize: 14,
    fontWeight: "600",
  },
});
