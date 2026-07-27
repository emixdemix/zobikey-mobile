import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Image,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
} from "react-native";
import * as WebBrowser from "expo-web-browser";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useRouter } from "expo-router";

import { LinearGradient } from "expo-linear-gradient";
import GradientButton from "@/components/GradientButton";
import BackButton from "@/components/BackButton";
import PageHeader from "@/components/PageHeader";
import BrandingHeader from "@/components/BrandingHeader";
import UpgradeModal from "@/components/UpgradeModal";
import { useTheme, gradientColors } from "@/lib/theme";
import { t } from "@/lib/i18n";
import {
  loadSessionToken,
  getBackupImage,
  clearSessionToken,
  type BackupImageSnapshot,
} from "@/lib/session";
import { encrypt } from "@/lib/imageCipher";
import { textToBytes } from "@/lib/imageProcessing";
import { encodeDocument, formatBytes } from "@/lib/documentCodec";
import * as api from "@/lib/api";
import {
  KEY_TYPE_MAX_BYTES,
  SEED_WORD_MAX_CHARS,
  canStoreAnotherKey,
  isKeyTypeAllowed,
  type Plan,
} from "@/lib/plans";
import { buildSignedUpgradeUrl } from "@/lib/signedUrl";

type TabKey = "hex" | "seed" | "string" | "qrcode" | "document";
type SeedSize = 12 | 24;
type DocumentFile = { filename: string; mime: string; bytes: Uint8Array };

const BASE64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64ToBytes(base64: string): Uint8Array {
  const lookup = new Uint8Array(128);
  for (let i = 0; i < BASE64_CHARS.length; i++) {
    lookup[BASE64_CHARS.charCodeAt(i)] = i;
  }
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
  return result;
}

export default function BackupKeysScreen() {
  const router = useRouter();
  const colors = useTheme();
  const [snapshot, setSnapshot] = useState<BackupImageSnapshot | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [keysCount, setKeysCount] = useState<number | null>(null);

  const [name, setName] = useState("");
  const [activeTab, setActiveTab] = useState<TabKey>("hex");
  const [hexValue, setHexValue] = useState("");
  const [seedSize, setSeedSize] = useState<SeedSize>(12);
  const [seedWords, setSeedWords] = useState<string[]>(Array(12).fill(""));
  const [plainText, setPlainText] = useState("");
  const [qrValue, setQrValue] = useState("");
  const [qrError, setQrError] = useState<string | null>(null);
  const [documentFile, setDocumentFile] = useState<DocumentFile | null>(null);
  const [documentError, setDocumentError] = useState<string | null>(null);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const scanLockRef = useRef(false);

  const [storing, setStoring] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);
  const [upgradeMessage, setUpgradeMessage] = useState<string | null>(null);

  useEffect(() => {
    getBackupImage().then((img) => {
      if (!img) {
        router.replace("/backup/upload");
        return;
      }
      setSnapshot(img);
    });

    loadSessionToken().then((token) => {
      if (!token) return;
      api.getBackupQuota(token).then((result) => {
        if (result.status === "success") {
          setPlan(result.plan);
          setKeysCount(result.keysCount);
        }
      });
    });
  }, []);

  const promptUpgrade = (messageKey: string) => {
    setUpgradeMessage(t(messageKey));
  };

  const handleUpgrade = async () => {
    setUpgradeMessage(null);
    const url = await buildSignedUpgradeUrl("/backup/upgrade");
    if (url) {
      await WebBrowser.openAuthSessionAsync(url, "zobiki://");
      await WebBrowser.coolDownAsync();
    }
  };

  const handleTabSelect = (tab: TabKey) => {
    if (tab === "seed" && plan && !isKeyTypeAllowed(plan, "seed12")) {
      promptUpgrade("upgradeModalSeedMessage");
      return;
    }
    if (tab === "qrcode" && plan && !isKeyTypeAllowed(plan, "qrcode")) {
      promptUpgrade("upgradeModalQrMessage");
      return;
    }
    if (tab === "document" && plan && !isKeyTypeAllowed(plan, "document")) {
      promptUpgrade("upgradeModalDocumentMessage");
      return;
    }
    setActiveTab(tab);
  };

  const handleHexChange = (text: string) => {
    setHexValue(
      text.replace(/[^0-9A-Fa-f]/g, "").slice(0, KEY_TYPE_MAX_BYTES.hex),
    );
  };

  const handleSeedSizeChange = (size: SeedSize) => {
    if (size === seedSize) return;
    setSeedSize(size);
    if (size === 12) {
      setSeedWords((prev) => prev.slice(0, 12));
    } else {
      setSeedWords((prev) => [...prev, ...Array(12).fill("")]);
    }
  };

  const handleSeedWordChange = (idx: number, value: string) => {
    const words = value.trim().split(/\s+/).filter(Boolean);

    if (words.length > 1) {
      if (words.length === 12 || words.length === 24) {
        const newSize = words.length as SeedSize;
        setSeedSize(newSize);
        setSeedWords(words.map((w) => w.slice(0, SEED_WORD_MAX_CHARS)));
      } else {
        setSeedWords((prev) => {
          const next = [...prev];
          for (let i = 0; i < words.length && idx + i < next.length; i++) {
            next[idx + i] = words[i].slice(0, SEED_WORD_MAX_CHARS);
          }
          return next;
        });
      }
      return;
    }
    setSeedWords((prev) => {
      const next = [...prev];
      next[idx] = value.slice(0, SEED_WORD_MAX_CHARS);
      return next;
    });
  };

  const openScanner = async () => {
    setQrError(null);
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        setQrError(t("keysQrCameraPermission"));
        return;
      }
    }
    scanLockRef.current = false;
    setScannerOpen(true);
  };

  const handleQrScanned = (data: string) => {
    if (scanLockRef.current) return;
    scanLockRef.current = true;
    const bytes = textToBytes(data);
    if (bytes.length > KEY_TYPE_MAX_BYTES.qrcode) {
      setQrError(
        t("keysQrTooBig", { max: formatBytes(KEY_TYPE_MAX_BYTES.qrcode) }),
      );
      setScannerOpen(false);
      return;
    }
    setQrValue(data);
    setQrError(null);
    setScannerOpen(false);
  };

  const handleDocumentPick = async () => {
    setDocumentError(null);
    const result = await DocumentPicker.getDocumentAsync({
      type: "*/*",
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    if (asset.size && asset.size > KEY_TYPE_MAX_BYTES.document) {
      setDocumentError(
        t("keysDocumentTooBig", {
          max: formatBytes(KEY_TYPE_MAX_BYTES.document),
        }),
      );
      return;
    }
    try {
      const base64 = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const bytes = base64ToBytes(base64);
      if (bytes.length > KEY_TYPE_MAX_BYTES.document) {
        setDocumentError(
          t("keysDocumentTooBig", {
            max: formatBytes(KEY_TYPE_MAX_BYTES.document),
          }),
        );
        return;
      }
      setDocumentFile({
        filename: asset.name,
        mime: asset.mimeType || "application/octet-stream",
        bytes,
      });
      if (!name.trim()) setName(asset.name);
    } catch (err) {
      console.error("[backup/keys] document read failed", err);
      setDocumentError(t("keysDocumentReadError"));
    }
  };

  const getActiveValue = (): Uint8Array | null => {
    if (activeTab === "hex") {
      return hexValue.length > 0 ? textToBytes(hexValue) : null;
    }
    if (activeTab === "string") {
      return plainText.length > 0 ? textToBytes(plainText) : null;
    }
    if (activeTab === "qrcode") {
      return qrValue.length > 0 ? textToBytes(qrValue) : null;
    }
    if (activeTab === "document") {
      if (!documentFile) return null;
      return encodeDocument(documentFile);
    }
    const phrase = seedWords
      .map((w) => w.trim())
      .filter(Boolean)
      .join(" ");
    return phrase.length > 0 ? textToBytes(phrase) : null;
  };

  const activeHasValue = (() => {
    if (activeTab === "hex") return hexValue.length > 0;
    if (activeTab === "string") return plainText.length > 0;
    if (activeTab === "qrcode") return qrValue.length > 0;
    if (activeTab === "document") return !!documentFile;
    return seedWords.every((w) => w.trim().length > 0);
  })();

  const canSubmit =
    name.trim().length > 0 && activeHasValue && !!snapshot && !storing;

  const resetForm = () => {
    setHexValue("");
    setSeedSize(12);
    setSeedWords(Array(12).fill(""));
    setPlainText("");
    setQrValue("");
    setQrError(null);
    setDocumentFile(null);
    setDocumentError(null);
    setName("");
  };

  const handleStore = async () => {
    setFeedback(null);
    if (!snapshot) {
      setFeedback({ kind: "error", message: t("keysStoreMissingImage") });
      return;
    }
    const token = await loadSessionToken();
    if (!token) {
      await clearSessionToken();
      router.replace("/");
      return;
    }
    if (plan && keysCount !== null && !canStoreAnotherKey(plan, keysCount)) {
      promptUpgrade("upgradeModalKeysMessage");
      return;
    }

    const bytes = getActiveValue();
    if (!bytes) return;

    let encryptedValue: number[];
    try {
      encryptedValue = encrypt(bytes, snapshot.capturedRGBAs);
    } catch (err) {
      console.error("[backup/keys] encrypt failed", err);
      setFeedback({ kind: "error", message: t("keysStoreError") });
      return;
    }

    const type: api.KeyType =
      activeTab === "hex"
        ? "hex"
        : activeTab === "string"
          ? "text"
          : activeTab === "qrcode"
            ? "qrcode"
            : activeTab === "document"
              ? "document"
              : seedSize === 24
                ? "seed24"
                : "seed12";

    setStoring(true);
    try {
      const result = await api.storeKey({
        token,
        name: name.trim(),
        encryptedValue,
        imageHash: snapshot.hash,
        type,
      });
      if (result.status === "success") {
        setFeedback({
          kind: "success",
          message: t("keysStoreSuccess", { name: result.name }),
        });
        setKeysCount((c) => (c === null ? null : c + 1));
        resetForm();
      } else if (result.status === "unauthorized") {
        await clearSessionToken();
        router.replace("/");
        return;
      } else if (result.status === "plan_limit") {
        promptUpgrade("upgradeModalKeysMessage");
      } else {
        console.error("[backup/keys] storeKey returned", result);
        setFeedback({ kind: "error", message: t("keysStoreError") });
      }
    } catch (err) {
      console.error("[backup/keys] storeKey threw", err);
      setFeedback({ kind: "error", message: t("keysStoreError") });
    } finally {
      setStoring(false);
    }
  };

  const tabKeyToPlanType = (k: TabKey): "hex" | "seed12" | "text" | "qrcode" | "document" =>
    k === "seed" ? "seed12" : k === "string" ? "text" : k;

  const tabs: { key: TabKey; label: string; gated: boolean }[] = (
    [
      { key: "hex", label: t("keysHexLabel") },
      { key: "string", label: t("keysStringLabel") },
      { key: "seed", label: t("keysSeedLabel") },
      { key: "qrcode", label: t("keysQrLabel") },
      { key: "document", label: t("keysDocumentLabel") },
    ] as { key: TabKey; label: string }[]
  ).map((tab) => ({
    ...tab,
    gated: !!plan && !isKeyTypeAllowed(plan, tabKeyToPlanType(tab.key)),
  }));

  return (
    <View
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <BrandingHeader />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <PageHeader title={t("keysTitle")} subtitle={t("keysDescription")} />

        {snapshot && (
          <View
            style={[
              styles.imageInfo,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {snapshot.thumbnailUri && (
              <Image
                source={{ uri: snapshot.thumbnailUri }}
                style={[styles.thumbnail, { borderColor: colors.border }]}
              />
            )}
            <View style={styles.imageInfoText}>
              <Text
                style={[styles.imageInfoLabel, { color: colors.textLight }]}
              >
                {t("keysCurrentImageLabel")}
              </Text>
              <Text
                style={[styles.imageInfoName, { color: colors.text }]}
                numberOfLines={1}
              >
                {snapshot.name || t("keysCurrentImageUnnamed")}
              </Text>
            </View>
          </View>
        )}

        <View style={styles.nameField}>
          <Text style={[styles.label, { color: colors.text }]}>
            {t("keysName")}
          </Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t("keysNamePlaceholder")}
            placeholderTextColor={colors.textLight}
            style={[
              styles.input,
              {
                borderColor: colors.border,
                color: colors.text,
                backgroundColor: colors.surface,
              },
            ]}
          />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.tabsRow,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          style={styles.tabsScroll}
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                onPress={() => handleTabSelect(tab.key)}
                style={styles.tab}
                activeOpacity={0.7}
              >
                {active ? (
                  <LinearGradient
                    colors={[...gradientColors]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.tabGradient}
                  >
                    <Text style={styles.tabTextActive}>{tab.label}</Text>
                    {tab.gated && (
                      <View style={styles.proBadgeOnGradient}>
                        <Text style={styles.proBadgeOnGradientText}>PRO</Text>
                      </View>
                    )}
                  </LinearGradient>
                ) : (
                  <View style={styles.tabInner}>
                    <Text style={[styles.tabText, { color: colors.textMuted }]}>
                      {tab.label}
                    </Text>
                    {tab.gated && (
                      <LinearGradient
                        colors={[...gradientColors]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.proBadge}
                      >
                        <Text style={styles.proBadgeText}>PRO</Text>
                      </LinearGradient>
                    )}
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View
          style={[
            styles.tabContent,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {activeTab === "hex" && (
            <>
              <Text style={[styles.hint, { color: colors.textMuted }]}>
                {t("keysHexHint")}
              </Text>
              <TextInput
                value={hexValue}
                onChangeText={handleHexChange}
                placeholder={t("keysHexPlaceholder")}
                placeholderTextColor={colors.textLight}
                style={[
                  styles.input,
                  styles.monoInput,
                  {
                    borderColor: colors.border,
                    color: colors.text,
                    backgroundColor: colors.background,
                  },
                ]}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </>
          )}

          {activeTab === "seed" && (
            <>
              <Text style={[styles.hint, { color: colors.textMuted }]}>
                {t("keysSeedPasteHint")}
              </Text>
              <View
                style={[
                  styles.seedSizeToggle,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                  },
                ]}
              >
                {([12, 24] as const).map((size) => (
                  <TouchableOpacity
                    key={size}
                    onPress={() => handleSeedSizeChange(size)}
                    style={[
                      styles.seedSizeBtn,
                      seedSize === size && { backgroundColor: colors.primary },
                    ]}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.seedSizeBtnText,
                        { color: colors.textMuted },
                        seedSize === size && { color: "#FFFFFF" },
                      ]}
                    >
                      {size === 12 ? t("keysSeed12Tab") : t("keysSeed24Tab")}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={styles.seedGrid}>
                {seedWords.map((word, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.seedWordContainer,
                      {
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.seedWordNumber,
                        { color: colors.textLight },
                      ]}
                    >
                      {idx + 1}.
                    </Text>
                    <TextInput
                      value={word}
                      onChangeText={(v) => handleSeedWordChange(idx, v)}
                      style={[styles.seedWordInput, { color: colors.text }]}
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  </View>
                ))}
              </View>
            </>
          )}

          {activeTab === "string" && (
            <>
              <Text style={[styles.hint, { color: colors.textMuted }]}>
                {t("keysStringHint")}
              </Text>
              <TextInput
                value={plainText}
                onChangeText={setPlainText}
                placeholder={t("keysStringPlaceholder")}
                placeholderTextColor={colors.textLight}
                style={[
                  styles.input,
                  styles.textArea,
                  {
                    borderColor: colors.border,
                    color: colors.text,
                    backgroundColor: colors.background,
                  },
                ]}
                multiline
                numberOfLines={4}
                maxLength={KEY_TYPE_MAX_BYTES.text}
              />
            </>
          )}

          {activeTab === "qrcode" && (
            <>
              <Text style={[styles.hint, { color: colors.textMuted }]}>
                {t("keysQrHint")}
              </Text>
              {qrValue ? (
                <View
                  style={[
                    styles.qrResultBox,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[styles.qrResultLabel, { color: colors.textLight }]}
                  >
                    {t("keysQrScannedLabel")}
                  </Text>
                  <Text
                    style={[styles.qrResultText, { color: colors.text }]}
                    selectable
                  >
                    {qrValue}
                  </Text>
                  <TouchableOpacity
                    onPress={openScanner}
                    style={[
                      styles.qrRescanBtn,
                      { borderColor: colors.primary },
                    ]}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[styles.qrRescanText, { color: colors.primary }]}
                    >
                      {t("keysQrRescan")}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  onPress={openScanner}
                  activeOpacity={0.85}
                  style={styles.qrOpenBtn}
                >
                  <LinearGradient
                    colors={[...gradientColors]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.qrOpenGradient}
                  >
                    <Text style={styles.qrOpenText}>
                      {t("keysQrOpenCamera")}
                    </Text>
                  </LinearGradient>
                </TouchableOpacity>
              )}
              {qrError && (
                <Text style={[styles.errorText, { color: colors.error }]}>
                  {qrError}
                </Text>
              )}
            </>
          )}

          {activeTab === "document" && (
            <>
              <Text style={[styles.hint, { color: colors.textMuted }]}>
                {t("keysDocumentHint")}
              </Text>
              {documentFile ? (
                <View
                  style={[
                    styles.docResultBox,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[styles.qrResultLabel, { color: colors.textLight }]}
                  >
                    {t("keysDocumentSelectedLabel")}
                  </Text>
                  <Text
                    style={[styles.docName, { color: colors.text }]}
                    numberOfLines={2}
                  >
                    {documentFile.filename}
                  </Text>
                  <Text style={[styles.docMeta, { color: colors.textMuted }]}>
                    {documentFile.mime}
                    {"  ·  "}
                    {formatBytes(documentFile.bytes.length)}
                  </Text>
                  <TouchableOpacity
                    onPress={handleDocumentPick}
                    style={[
                      styles.qrRescanBtn,
                      { borderColor: colors.primary },
                    ]}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[styles.qrRescanText, { color: colors.primary }]}
                    >
                      {t("keysDocumentReset")}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  onPress={handleDocumentPick}
                  activeOpacity={0.85}
                  style={styles.qrOpenBtn}
                >
                  <LinearGradient
                    colors={[...gradientColors]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.qrOpenGradient}
                  >
                    <Text style={styles.qrOpenText}>
                      {t("keysDocumentChoose")}
                    </Text>
                  </LinearGradient>
                </TouchableOpacity>
              )}
              {documentError && (
                <Text style={[styles.errorText, { color: colors.error }]}>
                  {documentError}
                </Text>
              )}
            </>
          )}
        </View>

        {feedback?.kind === "success" && (
          <Text style={[styles.successText, { color: colors.success }]}>
            {feedback.message}
          </Text>
        )}
        {feedback?.kind === "error" && (
          <Text style={[styles.errorText, { color: colors.error }]}>
            {feedback.message}
          </Text>
        )}

        <View style={styles.actions}>
          <BackButton onPress={() => router.push("/backup/upload")} />
          <GradientButton
            title={storing ? t("keysStoring") : t("keysStore")}
            onPress={handleStore}
            disabled={!canSubmit}
            loading={storing}
          />
        </View>
      </ScrollView>

      <Modal
        visible={scannerOpen}
        animationType="slide"
        onRequestClose={() => setScannerOpen(false)}
      >
        <View style={styles.scannerWrapper}>
          {scannerOpen && (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={({ data }) => handleQrScanned(data)}
            />
          )}
          <View style={styles.scannerOverlay}>
            <View style={styles.scannerFrame} />
            <Text style={styles.scannerHint}>{t("keysQrHint")}</Text>
            <TouchableOpacity
              onPress={() => setScannerOpen(false)}
              style={styles.scannerCloseBtn}
              activeOpacity={0.7}
            >
              <Text style={styles.scannerCloseText}>{t("close")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <UpgradeModal
        visible={!!upgradeMessage}
        message={upgradeMessage ?? ""}
        onClose={() => setUpgradeMessage(null)}
        onUpgrade={handleUpgrade}
      />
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
    paddingBottom: 60,
  },
  imageInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginBottom: 24,
  },
  thumbnail: {
    width: 56,
    height: 56,
    borderRadius: 12,
    borderWidth: 1,
  },
  imageInfoText: {
    flex: 1,
  },
  imageInfoLabel: {
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    fontWeight: "600",
  },
  imageInfoName: {
    fontSize: 14,
    fontWeight: "600",
    marginTop: 2,
  },
  nameField: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 8,
  },
  input: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: 8,
    fontSize: 16,
  },
  monoInput: {
    fontFamily: "monospace",
  },
  textArea: {
    minHeight: 100,
    textAlignVertical: "top",
  },
  tabsScroll: {
    marginBottom: 20,
  },
  tabsRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  tab: {
    borderRadius: 8,
    overflow: "hidden",
  },
  tabGradient: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  tabInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  tabText: {
    fontSize: 13,
    fontWeight: "600",
  },
  tabTextActive: {
    fontSize: 13,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  proBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  proBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  proBadgeOnGradient: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.25)",
  },
  proBadgeOnGradientText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  tabContent: {
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    marginBottom: 24,
  },
  hint: {
    fontSize: 13,
    marginBottom: 12,
  },
  seedSizeToggle: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 999,
    padding: 4,
    marginBottom: 16,
    alignSelf: "flex-start",
  },
  seedSizeBtn: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 999,
  },
  seedSizeBtnText: {
    fontSize: 13,
    fontWeight: "600",
  },
  seedGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  seedWordContainer: {
    flexDirection: "row",
    alignItems: "center",
    width: "47%",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  seedWordNumber: {
    fontSize: 12,
    fontFamily: "monospace",
    width: 24,
    textAlign: "right",
    marginRight: 4,
  },
  seedWordInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 4,
  },
  qrOpenBtn: {
    borderRadius: 999,
    overflow: "hidden",
    alignSelf: "flex-start",
  },
  qrOpenGradient: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 999,
  },
  qrOpenText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  qrResultBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  qrResultLabel: {
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    fontWeight: "600",
  },
  qrResultText: {
    fontFamily: "monospace",
    fontSize: 13,
  },
  qrRescanBtn: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  qrRescanText: {
    fontSize: 13,
    fontWeight: "600",
  },
  docResultBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  docName: {
    fontSize: 14,
    fontWeight: "600",
  },
  docMeta: {
    fontSize: 12,
  },
  successText: {
    fontWeight: "600",
    textAlign: "center",
    fontSize: 14,
    marginBottom: 16,
  },
  errorText: {
    fontWeight: "600",
    textAlign: "center",
    fontSize: 14,
    marginTop: 8,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
  scannerWrapper: {
    flex: 1,
    backgroundColor: "#000000",
  },
  scannerOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 80,
    paddingBottom: 60,
  },
  scannerFrame: {
    width: 260,
    height: 260,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: "#FFFFFF",
  },
  scannerHint: {
    color: "#FFFFFF",
    fontSize: 14,
    paddingHorizontal: 32,
    textAlign: "center",
  },
  scannerCloseBtn: {
    paddingVertical: 12,
    paddingHorizontal: 28,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  scannerCloseText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
});
