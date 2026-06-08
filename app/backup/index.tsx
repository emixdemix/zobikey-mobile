import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { useRouter } from "expo-router";

import GradientButton from "@/components/GradientButton";
import BackButton from "@/components/BackButton";
import PageHeader from "@/components/PageHeader";
import BrandingHeader from "@/components/BrandingHeader";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useTheme, gradientColors } from "@/lib/theme";
import { t } from "@/lib/i18n";
import { LinearGradient } from "expo-linear-gradient";
import { ensureSessionToken } from "@/lib/session";

const STEPS = [
  "backupInstructionsStep1",
  "backupInstructionsStep2",
  "backupInstructionsStep3",
  "backupInstructionsStep4",
  "backupInstructionsStep5",
];

export default function BackupInstructionsScreen() {
  const router = useRouter();
  const colors = useTheme();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    ensureSessionToken().then((token) => {
      if (token) {
        router.replace("/backup/upload");
      } else {
        setChecking(false);
      }
    });
  }, []);

  if (checking) return <View style={[styles.container, { backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }]}><LoadingSpinner /></View>;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <BrandingHeader />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <PageHeader
          title={t("backupInstructionsTitle")}
          subtitle={t("backupInstructionsIntro")}
        />

        <View style={styles.steps}>
          {STEPS.map((key, idx) => (
            <View key={key} style={styles.step}>
              <LinearGradient
                colors={[...gradientColors]}
                style={styles.stepNumber}
              >
                <Text style={styles.stepNumberText}>{idx + 1}</Text>
              </LinearGradient>
              <Text style={[styles.stepText, { color: colors.text }]}>{t(key)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.actions}>
          <BackButton onPress={() => router.push("/")} />
          <GradientButton
            title={t("continue")}
            onPress={() => router.push("/backup/email")}
          />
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
  steps: {
    gap: 16,
    marginBottom: 40,
  },
  step: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 16,
  },
  stepNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  stepNumberText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  stepText: {
    flex: 1,
    fontSize: 16,
    lineHeight: 24,
    paddingTop: 4,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
});
