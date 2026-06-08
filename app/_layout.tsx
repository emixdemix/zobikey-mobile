import { useEffect, useState } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View, useColorScheme, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { loadLocale } from "@/lib/i18n";
import TabBar from "@/components/TabBar";
import BiometricLock from "@/components/BiometricLock";
import TwoFactorApproval from "@/components/TwoFactorApproval";
import SplashScreen from "@/components/SplashScreen";
import PushPermissionPrompt from "@/components/PushPermissionPrompt";

function LayoutInner() {
  const scheme = useColorScheme();
  const colors = useTheme();
  const [localeReady, setLocaleReady] = useState(false);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    loadLocale().then(() => setLocaleReady(true));
  }, []);

  if (!localeReady) return null;
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <BiometricLock>
        <View style={styles.content}>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
              animation: "none",
            }}
          />
        </View>
        <TabBar />
        <TwoFactorApproval />
        <PushPermissionPrompt />
      </BiometricLock>
      {!splashDone && <SplashScreen onFinish={() => setSplashDone(true)} />}
    </SafeAreaView>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <LayoutInner />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
});
