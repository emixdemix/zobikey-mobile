import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Alert, ScrollView, TouchableOpacity, Modal, AppState, Linking } from "react-native";

import { CameraView, useCameraPermissions } from "expo-camera";
import QuickCrypto from "react-native-quick-crypto";
import BackButton from "@/components/BackButton";
import GradientButton from "@/components/GradientButton";
import PageHeader from "@/components/PageHeader";
import BrandingHeader from "@/components/BrandingHeader";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useTheme } from "@/lib/theme";
import { t, getLocale, setLocale, SUPPORTED_LOCALES, type SupportedLocale } from "@/lib/i18n";
import {
  saveRsaKeyPair,
  loadRsaPublicKey,
  saveLinkedEmail,
  loadLinkedEmail,
  loadLinkedAt,
  loadSessionToken,
  ensureSessionToken,
  clearRsaKeyPair,
  clearLinkedEmail,
  clearSessionToken,
} from "@/lib/session";
import * as api from "@/lib/api";
import { setTwoFactorEnabled as setGlobalTwoFactor } from "@/lib/twoFactorState";
import {
  disablePushNotifications,
  getOsPushPermissionStatus,
  getPushPermissionStatus,
  markPushPermissionAsked,
  requestAndRegisterPushToken,
  syncPushTokenWithBackend,
} from "@/lib/push";
import * as WebBrowser from "expo-web-browser";
import { buildSignedUpgradeUrl } from "@/lib/signedUrl";
import { useRouter } from "expo-router";

type ScanState = "idle" | "scanning" | "processing" | "success";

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

export default function SettingsScreen() {
  const router = useRouter();
  const colors = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [alreadyLinked, setAlreadyLinked] = useState(false);
  const [linkedEmail, setLinkedEmail] = useState<string | null>(null);
  const [linkedAt, setLinkedAt] = useState<string | null>(null);
  const [images, setImages] = useState<api.CustomerImageSummary[] | null>(null);
  const [plan, setPlan] = useState<api.Plan | null>(null);
  const [otherDeviceConnected, setOtherDeviceConnected] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [twoFactorToggling, setTwoFactorToggling] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [showDisconnectModal, setShowDisconnectModal] = useState(false);
  const [locale, setLocaleState] = useState<SupportedLocale>(getLocale());
  const [pushOsStatus, setPushOsStatus] = useState<"granted" | "denied" | "unknown">("unknown");
  const [pushAppStatus, setPushAppStatus] = useState<"granted" | "denied" | "unknown">("unknown");
  const [pushBusy, setPushBusy] = useState(false);
  const [showPushBlockedModal, setShowPushBlockedModal] = useState(false);
  const processingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      const [os, app] = await Promise.all([
        getOsPushPermissionStatus(),
        getPushPermissionStatus(),
      ]);
      if (!cancelled) {
        setPushOsStatus(os);
        setPushAppStatus(app);
      }
    };
    refresh();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);

  const pushEnabled = pushAppStatus === "granted";

  const handleTogglePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushEnabled) {
        const session = await loadSessionToken();
        if (session) await disablePushNotifications(session);
        await markPushPermissionAsked(false);
        setPushAppStatus("denied");
        return;
      }

      const osStatus = await getOsPushPermissionStatus();
      if (osStatus === "denied") {
        setShowPushBlockedModal(true);
        return;
      }
      const { granted } = await requestAndRegisterPushToken();
      await markPushPermissionAsked(granted);
      const [refreshedOs, refreshedApp] = await Promise.all([
        getOsPushPermissionStatus(),
        getPushPermissionStatus(),
      ]);
      setPushOsStatus(refreshedOs);
      setPushAppStatus(refreshedApp);
      if (granted) {
        const session = await loadSessionToken();
        if (session) {
          await syncPushTokenWithBackend(session, { forceIfNotSent: true });
        }
      } else {
        setShowPushBlockedModal(true);
      }
    } finally {
      setPushBusy(false);
    }
  };

  useEffect(() => {
    (async () => {
      const key = await loadRsaPublicKey();
      if (key) {
        setAlreadyLinked(true);
        const email = await loadLinkedEmail();
        const at = await loadLinkedAt();
        setLinkedEmail(email);
        setLinkedAt(at);
      }

      const token = await loadSessionToken();
      if (token) {
        api.getCustomerImages(token).then((res) => {
          if (res.status === "success") setImages(res.images);
        });
        api.getCustomerPlan(token).then((res) => {
          if (res.status === "success") {
            setPlan(res.plan);
            setTwoFactorEnabled(res.twoFactorEnabled);
            setGlobalTwoFactor(res.twoFactorEnabled);
            if (!alreadyLinked && res.deviceConnected) {
              setOtherDeviceConnected(true);
            }
          }
        });
      }
    })();
  }, []);

  const handleScanPress = async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert(t("settingsButton"), t("settingsCameraPermission"));
        return;
      }
    }
    setScanState("scanning");
  };

  const handleBarCodeScanned = async (result: { data: string }) => {
    if (processingRef.current) return;
    processingRef.current = true;
    setScanState("processing");

    let parsed: { publicKey?: string; token?: string; signature?: string };
    try {
      parsed = JSON.parse(result.data);
    } catch {
      Alert.alert(t("settingsButton"), t("settingsConnectError"));
      processingRef.current = false;
      setScanState("idle");
      return;
    }

    if (!parsed.publicKey || !parsed.token || !parsed.signature) {
      Alert.alert(t("settingsButton"), t("settingsConnectError"));
      processingRef.current = false;
      setScanState("idle");
      return;
    }

    const qrPublicKey = parsed.publicKey;
    const qrToken = parsed.token;
    const qrSignature = parsed.signature;

    try {
      const keyPair = await QuickCrypto.subtle.generateKey(
        {
          name: "RSA-PSS",
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: "SHA-256",
        },
        true,
        ["sign", "verify"],
      );

      const { publicKey, privateKey } = keyPair as {
        publicKey: any;
        privateKey: any;
      };
      const publicKeyBuffer = (await QuickCrypto.subtle.exportKey(
        "spki",
        publicKey,
      )) as ArrayBuffer;
      const privateKeyBuffer = (await QuickCrypto.subtle.exportKey(
        "pkcs8",
        privateKey,
      )) as ArrayBuffer;

      const publicKeyBase64 = arrayBufferToBase64(publicKeyBuffer);
      const privateKeyBase64 = arrayBufferToBase64(privateKeyBuffer);

      await saveRsaKeyPair(publicKeyBase64, privateKeyBase64);

      const apiResult = await api.verifyMobile({
        token: qrToken,
        mobilePublicKey: publicKeyBase64,
        qrCode: {
          publicKey: qrPublicKey,
          token: qrToken,
          signature: qrSignature,
        },
      });
      if (apiResult.status === "success") {
        await saveLinkedEmail(apiResult.email);
        // Sign a fresh challenge with the just-saved keypair so the user can
        // jump straight to Backup/Restore without a round trip through Home.
        const token = await ensureSessionToken();
        if (token) {
          api.getCustomerPlan(token).then((res) => {
            if (res.status === "success") {
              setGlobalTwoFactor(res.twoFactorEnabled);
              setTwoFactorEnabled(res.twoFactorEnabled);
              setPlan(res.plan);
            }
          });
          syncPushTokenWithBackend(token, { forceIfNotSent: true }).catch(
            (err) =>
              console.error("[settings/scan] syncPushTokenWithBackend failed", err),
          );
        }
        setLinkedEmail(apiResult.email);
        setLinkedAt(new Date().toISOString());
        setAlreadyLinked(true);
        setScanState("success");
      } else {
        Alert.alert(t("settingsButton"), t("settingsConnectError"));
        processingRef.current = false;
        setScanState("idle");
      }
    } catch (err) {
      console.error("[settings/scan]", err);
      Alert.alert(t("settingsButton"), t("settingsConnectError"));
      processingRef.current = false;
      setScanState("idle");
    }
  };

  const handleDisconnect = () => {
    setShowDisconnectModal(true);
  };

  const confirmDisconnect = async () => {
    setShowDisconnectModal(false);
    setDisconnecting(true);
    try {
      const token = await loadSessionToken();
      if (token) {
        await api.disconnectDevice(token);
      }
      await clearRsaKeyPair();
      await clearLinkedEmail();
      await clearSessionToken();
      setAlreadyLinked(false);
      setLinkedEmail(null);
      setLinkedAt(null);
      setImages(null);
      setPlan(null);
      setOtherDeviceConnected(false);
    } catch (err) {
      console.error("[settings/disconnect]", err);
    } finally {
      setDisconnecting(false);
    }
  };

  const handleLogout = async () => {
    try {
      const token = await loadSessionToken();
      if (token) await api.logout(token);
    } catch (err) {
      console.error("[settings/logout]", err);
    } finally {
      await clearSessionToken();
      router.replace("/");
    }
  };

  const handleTwoFactorToggle = async () => {
    const token = await loadSessionToken();
    if (!token) return;
    setTwoFactorToggling(true);
    try {
      const result = await api.toggleTwoFa(token, !twoFactorEnabled);
      if (result.status === "success") {
        setTwoFactorEnabled(result.enabled);
        setGlobalTwoFactor(result.enabled);
      }
    } catch (err) {
      console.error("[settings/twofa]", err);
    } finally {
      setTwoFactorToggling(false);
    }
  };

  const handleLanguageChange = async (newLocale: SupportedLocale) => {
    setLocale(newLocale);
    setLocaleState(newLocale);
    const token = await loadSessionToken();
    if (token) {
      api.setCustomerLocale(token, newLocale);
    }
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  if (scanState === "scanning") {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={styles.cameraContainer}>
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={handleBarCodeScanned}
          />
          <View style={styles.cameraOverlay}>
            <View style={[styles.scanFrame, { borderColor: colors.primary }]} />
          </View>
          <View style={styles.cameraActions}>
            <BackButton onPress={() => setScanState("idle")} />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <BrandingHeader />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <PageHeader title={t("settingsButton")} subtitle="" />

        {linkedEmail && (
          <View style={[styles.infoCard, { borderColor: colors.border }]}>
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>{t("settingsLinkedEmail")}</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>{linkedEmail}</Text>
            </View>
            {linkedAt && (
              <View style={styles.infoRow}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>{t("settingsLinkedSince")}</Text>
                <Text style={[styles.infoValue, { color: colors.text }]}>{formatDate(linkedAt)}</Text>
              </View>
            )}
            {plan && (
              <View style={styles.infoRow}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>{t("settingsPlanLabel")}</Text>
                <Text style={[styles.infoValue, { color: colors.text }]}>
                  {t(plan === "basic" ? "planBasicTitle" : plan === "intermediate" ? "planIntermediateTitle" : "planUnlimitedTitle")}
                </Text>
              </View>
            )}
            {plan && plan !== "unlimited" && (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={async () => {
                  const url = await buildSignedUpgradeUrl("/backup/upgrade");
                  if (url) {
                    await WebBrowser.openAuthSessionAsync(url, "zobiki://");
                    await WebBrowser.coolDownAsync();
                  }
                }}
              >
                <Text style={[styles.upgradeLink, { color: colors.primary }]}>
                  {t("settingsUpgradeLink")}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        <View style={[styles.infoCard, { borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>{t("settingsLanguageTitle")}</Text>
          <View style={styles.languageRow}>
            {SUPPORTED_LOCALES.map((loc) => (
              <TouchableOpacity
                key={loc}
                onPress={() => handleLanguageChange(loc)}
                activeOpacity={0.7}
                style={[
                  styles.languageBtn,
                  { borderColor: locale === loc ? colors.primary : colors.border },
                  locale === loc && { backgroundColor: colors.primary + "12" },
                ]}
              >
                <Text
                  style={[
                    styles.languageBtnText,
                    { color: locale === loc ? colors.primary : colors.textMuted },
                  ]}
                >
                  {t(`settingsLanguage${loc.toUpperCase()}`)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {images !== null && (
          <View style={[styles.infoCard, { borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{t("settingsImagesTitle")}</Text>
            {images.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>{t("settingsNoImages")}</Text>
            ) : (
              images.map((img) => (
                <View key={img.hash} style={[styles.summaryRow, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.summaryName, { color: colors.text }]} numberOfLines={1}>
                    {img.name}
                  </Text>
                  <Text style={[styles.summaryDetail, { color: colors.textMuted }]}>
                    {t("settingsImageKeys", { count: String(img.keysCount) })}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        <Text style={[styles.sectionHeader, { color: colors.text }]}>{t("settingsSecurityTitle")}</Text>

        <View style={[styles.infoCard, styles.connectSection, { borderColor: colors.border }]}>
          <Text style={[styles.connectTitle, { color: colors.text }]}>{t("settingsConnectTitle")}</Text>
          <Text style={[styles.connectDescription, { color: colors.textMuted }]}>
            {t("settingsConnectDescription")}
          </Text>

          {scanState === "success" && (
            <View style={[styles.successBox, { backgroundColor: colors.successBg, borderColor: colors.successBorder }]}>
              <Text style={[styles.successText, { color: colors.success }]}>
                {t("settingsConnectSuccess")}
              </Text>
            </View>
          )}

          {!alreadyLinked && otherDeviceConnected && scanState === "idle" && (
            <View style={[styles.warningBox, { backgroundColor: colors.warning + "12", borderColor: colors.warning + "44" }]}>
              <Text style={[styles.warningText, { color: colors.warning }]}>
                {t("settingsOtherDeviceConnected")}
              </Text>
            </View>
          )}

          {scanState === "processing" && (
            <LoadingSpinner size={32} />
          )}

          {alreadyLinked && scanState !== "success" && (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleDisconnect}
              disabled={disconnecting}
              style={[styles.disconnectButton, { borderColor: colors.error }]}
            >
              <Text style={[styles.disconnectText, { color: colors.error }]}>
                {disconnecting ? t("uploadProcessing") : t("settingsDisconnectButton")}
              </Text>
            </TouchableOpacity>
          )}

          {!alreadyLinked && scanState !== "success" && (
            <GradientButton
              title={t("settingsConnectButton")}
              onPress={handleScanPress}
              disabled={scanState === "processing"}
            />
          )}
        </View>

        <View style={[styles.infoCard, styles.connectSection, { borderColor: colors.border }]}>
          <Text style={[styles.connectTitle, { color: colors.text }]}>
            {t("settingsSessionTitle")}
          </Text>
          <Text style={[styles.connectDescription, { color: colors.textMuted }]}>
            {t("settingsSessionDescription")}
          </Text>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={handleLogout}
            style={[styles.logoutButton, { borderColor: colors.error }]}
          >
            <Text style={[styles.logoutText, { color: colors.error }]}>
              logout
            </Text>
          </TouchableOpacity>
        </View>

        {alreadyLinked && (
          <View style={[styles.infoCard, { borderColor: colors.border }]}>
            <Text style={[styles.connectTitle, { color: colors.text }]}>{t("settingsTwoFactorTitle")}</Text>
            <Text style={[styles.twoFactorDescription, { color: colors.textMuted }]}>
              {t("settingsTwoFactorDescription")}
            </Text>
            <View style={styles.twoFactorRow}>
              <Text style={[styles.twoFactorLabel, { color: colors.textMuted }]}>
                {twoFactorEnabled ? t("settingsTwoFactorEnabled") : t("settingsTwoFactorDisabled")}
              </Text>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={handleTwoFactorToggle}
                disabled={twoFactorToggling}
                style={[
                  styles.toggleTrack,
                  { backgroundColor: twoFactorEnabled ? colors.primary : colors.border },
                  twoFactorToggling && { opacity: 0.6 },
                ]}
              >
                <View
                  style={[
                    styles.toggleThumb,
                    twoFactorEnabled && styles.toggleThumbActive,
                  ]}
                />
              </TouchableOpacity>
            </View>
          </View>
        )}

        <View style={[styles.infoCard, { borderColor: colors.border }]}>
          <Text style={[styles.connectTitle, { color: colors.text }]}>{t("settingsNotificationsTitle")}</Text>
          <Text style={[styles.twoFactorDescription, { color: colors.textMuted }]}>
            {t("settingsNotificationsDescription")}
          </Text>
          <View style={styles.twoFactorRow}>
            <Text style={[styles.twoFactorLabel, { color: colors.textMuted }]}>
              {pushEnabled ? t("settingsNotificationsEnabled") : t("settingsNotificationsDisabled")}
            </Text>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleTogglePush}
              disabled={pushBusy}
              style={[
                styles.toggleTrack,
                { backgroundColor: pushEnabled ? colors.primary : colors.border },
                pushBusy && { opacity: 0.6 },
              ]}
            >
              <View
                style={[
                  styles.toggleThumb,
                  pushEnabled && styles.toggleThumbActive,
                ]}
              />
            </TouchableOpacity>
          </View>
          {pushOsStatus === "denied" && (
            <Text style={[styles.twoFactorDescription, { color: colors.textMuted }]}>
              {t("settingsNotificationsBlockedHint")}
            </Text>
          )}
        </View>

        <View style={[styles.infoCard, { borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>{t("settingsLegalTitle")}</Text>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => Linking.openURL("https://www.zobiki.com/terms")}
            style={styles.legalRow}
          >
            <Text style={[styles.legalLink, { color: colors.primary }]}>{t("settingsLegalTerms")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => Linking.openURL("https://www.zobiki.com/privacy-policy")}
            style={styles.legalRow}
          >
            <Text style={[styles.legalLink, { color: colors.primary }]}>{t("settingsLegalPrivacy")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => Linking.openURL("https://www.sideoslab.com/imprint")}
            style={styles.legalRow}
          >
            <Text style={[styles.legalLink, { color: colors.primary }]}>{t("settingsLegalImpressum")}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.actions}>
          <BackButton onPress={() => router.push("/")} />
        </View>
      </ScrollView>

      <Modal
        visible={showDisconnectModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDisconnectModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {t("settingsDisconnectTitle")}
            </Text>
            <Text style={[styles.modalMessage, { color: colors.textMuted }]}>
              {t("settingsDisconnectConfirm")}
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={() => setShowDisconnectModal(false)}
                activeOpacity={0.7}
                style={[styles.modalBtn, { backgroundColor: colors.border + "44" }]}
              >
                <Text style={[styles.modalBtnText, { color: colors.textMuted }]}>
                  {t("back")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={confirmDisconnect}
                activeOpacity={0.7}
                style={[styles.modalBtn, { backgroundColor: colors.error + "18" }]}
              >
                <Text style={[styles.modalBtnText, { color: colors.error }]}>
                  {t("settingsDisconnectButton")}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showPushBlockedModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPushBlockedModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {t("settingsNotificationsTitle")}
            </Text>
            <Text style={[styles.modalMessage, { color: colors.textMuted }]}>
              {t("settingsNotificationsBlockedHint")}
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={() => setShowPushBlockedModal(false)}
                activeOpacity={0.7}
                style={[styles.modalBtn, { backgroundColor: colors.border + "44" }]}
              >
                <Text style={[styles.modalBtnText, { color: colors.textMuted }]}>
                  {t("close")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setShowPushBlockedModal(false);
                  Linking.openSettings();
                }}
                activeOpacity={0.7}
                style={[styles.modalBtn, { backgroundColor: colors.primary + "18" }]}
              >
                <Text style={[styles.modalBtnText, { color: colors.primary }]}>
                  {t("settingsNotificationsOpenSettings")}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  infoCard: {
    width: "100%",
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    marginBottom: 20,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  infoLabel: {
    fontSize: 13,
    fontWeight: "500",
  },
  infoValue: {
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "right",
  },
  upgradeLink: {
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 6,
  },
  languageRow: {
    flexDirection: "row",
    gap: 10,
  },
  languageBtn: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  languageBtnText: {
    fontSize: 13,
    fontWeight: "600",
  },
  twoFactorDescription: {
    fontSize: 13,
    lineHeight: 18,
  },
  twoFactorRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  twoFactorLabel: {
    fontSize: 13,
    fontWeight: "500",
  },
  toggleTrack: {
    width: 48,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  toggleThumb: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  toggleThumbActive: {
    transform: [{ translateX: 20 }],
  },
  disconnectButton: {
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 20,
    alignSelf: "center",
    marginTop: 12,
  },
  disconnectText: {
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  logoutButton: {
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignSelf: "center",
    marginBottom: 20,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
  },
  section: {
    width: "100%",
    marginBottom: 20,
  },
  sectionHeader: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 12,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  summaryName: {
    fontSize: 14,
    flex: 1,
  },
  summaryDetail: {
    fontSize: 13,
    marginLeft: 8,
  },
  emptyText: {
    fontSize: 14,
  },
  connectSection: {
    alignItems: "center",
    gap: 12,
  },
  connectTitle: {
    fontSize: 16,
    fontWeight: "600",
  },
  connectDescription: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
  successBox: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    width: "100%",
  },
  successText: {
    fontSize: 14,
    fontWeight: "500",
    textAlign: "center",
  },
  warningBox: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    width: "100%",
  },
  warningText: {
    fontSize: 13,
    fontWeight: "500",
    textAlign: "center",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
  legalRow: {
    paddingVertical: 8,
  },
  legalLink: {
    fontSize: 14,
    fontWeight: "500",
  },
  cameraContainer: {
    flex: 1,
  },
  camera: {
    flex: 1,
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
  },
  scanFrame: {
    width: 220,
    height: 220,
    borderWidth: 3,
    borderRadius: 16,
  },
  cameraActions: {
    position: "absolute",
    bottom: 40,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    borderRadius: 20,
    padding: 24,
    gap: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 8,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  modalMessage: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 8,
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
  },
  modalBtnText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
