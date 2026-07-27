import React, { useEffect, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { gradientColors, useTheme } from "@/lib/theme";
import { t } from "@/lib/i18n";
import { ensureSessionToken } from "@/lib/session";
import {
  hasAskedForPushPermission,
  markPushPermissionAsked,
  requestAndRegisterPushToken,
  syncPushTokenWithBackend,
} from "@/lib/push";

export default function PushPermissionPrompt() {
  const colors = useTheme();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    hasAskedForPushPermission().then((asked) => {
      if (!cancelled && !asked) setVisible(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const close = () => {
    setVisible(false);
  };

  const onSkip = async () => {
    await markPushPermissionAsked(false);
    close();
  };

  const onEnable = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { granted } = await requestAndRegisterPushToken();
      await markPushPermissionAsked(granted);
      if (granted) {
        const session = await ensureSessionToken();
        if (session) await syncPushTokenWithBackend(session);
      }
    } finally {
      setBusy(false);
      close();
    }
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onSkip}
    >
      <Pressable style={styles.backdrop} onPress={onSkip}>
        <Pressable
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <Image
            source={require("@/assets/icon.png")}
            style={styles.logo}
            resizeMode="contain"
          />
          <Text style={[styles.title, { color: colors.text }]}>
            {t("pushPromptTitle")}
          </Text>
          <Text style={[styles.body, { color: colors.textMuted }]}>
            {t("pushPromptBody")}
          </Text>

          <View style={styles.actions}>
            <TouchableOpacity
              onPress={onSkip}
              disabled={busy}
              style={[styles.skipBtn, { borderColor: colors.border }]}
              activeOpacity={0.7}
            >
              <Text
                style={[styles.skipText, { color: colors.textMuted }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {t("pushPromptSkip")}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={onEnable}
              disabled={busy}
              activeOpacity={0.85}
              style={styles.enableBtnWrapper}
            >
              <LinearGradient
                colors={[...gradientColors]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.enableBtn}
              >
                <Text
                  style={styles.enableText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {t("pushPromptContinue")}
                </Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.45)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 20,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 8,
  },
  logo: {
    width: 72,
    height: 72,
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 8,
  },
  body: {
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
    marginBottom: 24,
  },
  actions: {
    flexDirection: "row",
    alignItems: "stretch",
    justifyContent: "center",
    gap: 12,
    width: "100%",
  },
  skipBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  skipText: {
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
    textAlign: "center",
  },
  enableBtnWrapper: {
    flex: 1,
    borderRadius: 999,
    overflow: "hidden",
  },
  enableBtn: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  enableText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
    textAlign: "center",
  },
});
