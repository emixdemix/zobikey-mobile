import React, { useEffect, useState, useCallback, useRef } from "react";
import { View, Text, StyleSheet, AppState, AppStateStatus } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import { useTheme } from "@/lib/theme";
import GradientButton from "./GradientButton";

const LOCK_THRESHOLD_MS = 10 * 60_000;

export default function BiometricLock({ children }: { children: React.ReactNode }) {
  const colors = useTheme();
  const [locked, setLocked] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const appState = useRef(AppState.currentState);
  const backgroundAtRef = useRef<number | null>(null);

  const authenticate = useCallback(async () => {
    setError(null);
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) {
      setLocked(false);
      return;
    }

    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!isEnrolled) {
      setLocked(false);
      return;
    }

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: "Unlock Zobiki",
      fallbackLabel: "Use passcode",
      disableDeviceFallback: false,
    });

    if (result.success) {
      setLocked(false);
    } else {
      setError(result.error === "user_cancel" ? "Authentication cancelled" : "Authentication failed");
    }
  }, []);

  useEffect(() => {
    authenticate();
  }, [authenticate]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState: AppStateStatus) => {
      if (appState.current === "active" && nextState === "background") {
        backgroundAtRef.current = Date.now();
      }
      if (appState.current === "background" && nextState === "active") {
        const elapsed = backgroundAtRef.current ? Date.now() - backgroundAtRef.current : Infinity;
        backgroundAtRef.current = null;
        if (elapsed >= LOCK_THRESHOLD_MS) {
          setLocked(true);
          authenticate();
        }
      }
      appState.current = nextState;
    });

    return () => subscription.remove();
  }, [authenticate]);

  return (
    <View style={styles.root}>
      {children}
      {locked && (
        <View style={[styles.container, { backgroundColor: colors.background }]}>
          <Text style={[styles.icon]}>🔒</Text>
          <Text style={[styles.title, { color: colors.text }]}>Zobiki is locked</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            Authenticate to continue
          </Text>
          {error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}
          <GradientButton title="Unlock" onPress={authenticate} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
    padding: 32,
  },
  icon: {
    fontSize: 48,
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: "600",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    marginBottom: 24,
  },
  error: {
    fontSize: 14,
    marginBottom: 16,
  },
});
