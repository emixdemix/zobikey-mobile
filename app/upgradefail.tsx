import React from "react";
import { View, StyleSheet } from "react-native";
import { useRouter } from "expo-router";

import GradientButton from "@/components/GradientButton";
import PageHeader from "@/components/PageHeader";
import BrandingHeader from "@/components/BrandingHeader";
import { useTheme } from "@/lib/theme";
import { t } from "@/lib/i18n";

export default function UpgradeFailScreen() {
  const router = useRouter();
  const colors = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <BrandingHeader />
      <View style={styles.content}>
        <PageHeader
          title={t("upgradeFailTitle")}
          subtitle={t("upgradeFailMessage")}
          subtitleColor={colors.error}
        />
        <GradientButton
          title={t("upgradeFailButton")}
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
