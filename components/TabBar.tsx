import React, { useState, useEffect } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { useRouter, usePathname } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme";
import { t, onLocaleChange } from "@/lib/i18n";

type Tab = "backup" | "restore" | "settings";

export default function TabBar() {
  const router = useRouter();
  const pathname = usePathname();
  const colors = useTheme();
  const [, forceUpdate] = useState(0);

  useEffect(() => onLocaleChange(() => forceUpdate((n) => n + 1)), []);

  const activeTab: Tab | null = pathname.startsWith("/settings")
    ? "settings"
    : pathname.startsWith("/restore")
      ? "restore"
      : pathname.startsWith("/backup")
        ? "backup"
        : null;

  const handlePress = (tab: Tab) => {
    if (tab === "backup") router.push("/backup");
    else if (tab === "restore") router.push("/restore");
    else router.push("/settings");
  };

  return (
    <View style={[styles.tabBar, { borderTopColor: colors.border, backgroundColor: colors.background }]}>
      <TouchableOpacity
        style={styles.tabItem}
        onPress={() => handlePress("backup")}
        activeOpacity={0.7}
      >
        <Ionicons
          name="cloud-upload-outline"
          size={24}
          color={activeTab === "backup" ? colors.primary : colors.textMuted}
        />
        <Text
          style={[
            styles.tabLabel,
            { color: colors.textMuted },
            activeTab === "backup" && { color: colors.primary, fontWeight: "600" },
          ]}
        >
          {t("backupButton")}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.tabItem}
        onPress={() => handlePress("restore")}
        activeOpacity={0.7}
      >
        <Ionicons
          name="cloud-download-outline"
          size={24}
          color={activeTab === "restore" ? colors.primary : colors.textMuted}
        />
        <Text
          style={[
            styles.tabLabel,
            { color: colors.textMuted },
            activeTab === "restore" && { color: colors.primary, fontWeight: "600" },
          ]}
        >
          {t("restoreButton")}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.tabItem}
        onPress={() => handlePress("settings")}
        activeOpacity={0.7}
      >
        <Ionicons
          name="settings-outline"
          size={24}
          color={activeTab === "settings" ? colors.primary : colors.textMuted}
        />
        <Text
          style={[
            styles.tabLabel,
            { color: colors.textMuted },
            activeTab === "settings" && { color: colors.primary, fontWeight: "600" },
          ]}
        >
          {t("settingsButton")}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: "row",
    borderTopWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: "500",
  },
});
