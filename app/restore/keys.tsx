import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Image,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";

import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import QRCode from "react-native-qrcode-svg";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import BackButton from "@/components/BackButton";
import GradientButton from "@/components/GradientButton";
import PageHeader from "@/components/PageHeader";
import BrandingHeader from "@/components/BrandingHeader";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useTheme, gradientColors } from "@/lib/theme";
import { t } from "@/lib/i18n";
import {
  loadSessionToken,
  clearSessionToken,
  getRestoreImage,
  type RestoreImageSnapshot,
} from "@/lib/session";
import { decrypt, encrypt } from "@/lib/imageCipher";
import { bytesToText, textToBytes } from "@/lib/imageProcessing";
import {
  parseDocumentBytes,
  formatBytes,
  type DocumentPayload,
} from "@/lib/documentCodec";
import * as api from "@/lib/api";
import * as Clipboard from "expo-clipboard";
import { KEY_TYPE_MAX_BYTES, SEED_WORD_MAX_CHARS } from "@/lib/plans";

type ListState =
  | { kind: "loading" }
  | { kind: "no_image" }
  | { kind: "error" }
  | {
      kind: "ready";
      capturedRGBAs: number[];
      keys: api.RestoreKey[];
    };

function offsetsAlignWithServer(local: number[], remote: number[]): boolean {
  if (local.length !== remote.length) return false;
  for (let i = 0; i < local.length; i++) {
    if (local[i] !== remote[i]) return false;
  }
  return true;
}

const TYPE_LABELS: Record<api.KeyType, string> = {
  hex: "keysListTypeHex",
  seed12: "keysListTypeSeed12",
  seed24: "keysListTypeSeed24",
  text: "keysListTypeText",
  qrcode: "keysListTypeQr",
  document: "keysListTypeDocument",
};

function bytesToBase64(bytes: Uint8Array): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[a >> 2];
    out += chars[((a & 3) << 4) | (b >> 4)];
    out +=
      i + 1 < bytes.length ? chars[((b & 15) << 2) | (c >> 6)] : "=";
    out += i + 2 < bytes.length ? chars[c & 63] : "=";
  }
  return out;
}

function safeFileName(name: string): string {
  return (
    name
      .replace(/[\/\\:*?"<>|]/g, "_")
      .replace(/\s+/g, " ")
      .trim() || "document"
  );
}

export default function RestoreKeysScreen() {
  const router = useRouter();
  const colors = useTheme();
  const [list, setList] = useState<ListState>({ kind: "loading" });
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [decrypted, setDecrypted] = useState<string | null>(null);
  const [decryptedDocument, setDecryptedDocument] =
    useState<DocumentPayload | null>(null);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [imageSnapshot, setImageSnapshot] = useState<RestoreImageSnapshot | null>(null);
  const [copied, setCopied] = useState(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editHex, setEditHex] = useState("");
  const [editSeedWords, setEditSeedWords] = useState<string[]>([]);
  const [editSeedSize, setEditSeedSize] = useState<12 | 24>(12);
  const [editText, setEditText] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const snapshot = await getRestoreImage();
      if (!snapshot?.hash) {
        router.replace("/restore/upload");
        return;
      }
      setImageSnapshot(snapshot);

      const localOffsets = snapshot.offsets;
      const localCaptured = snapshot.capturedRGBAs;
      if (
        !localOffsets ||
        localOffsets.length === 0 ||
        !localCaptured ||
        localCaptured.length === 0
      ) {
        router.replace("/restore/upload");
        return;
      }

      const token = await loadSessionToken();
      if (!token) {
        await clearSessionToken();
        router.replace("/");
        return;
      }

      try {
        const result = await api.getKeysByImageHash(token, snapshot.hash);
        if (result.status === "success") {
          if (!offsetsAlignWithServer(localOffsets, result.offsets)) {
            setList({ kind: "no_image" });
            return;
          }
          setList({
            kind: "ready",
            capturedRGBAs: localCaptured,
            keys: result.keys,
          });
        } else if (result.status === "unauthorized") {
          await clearSessionToken();
          router.replace("/");
          return;
        } else if (result.status === "no_image") {
          setList({ kind: "no_image" });
        } else {
          setList({ kind: "error" });
        }
      } catch {
        setList({ kind: "error" });
      }
    })();
  }, []);

  const handleSelect = (idx: number) => {
    if (list.kind !== "ready") return;
    setDecryptError(null);
    setCopied(false);
    setSelectedIdx(idx);
    setDecrypted(null);
    setDecryptedDocument(null);
    const key = list.keys[idx];
    try {
      const bytes = decrypt(key.encryptedValue, list.capturedRGBAs);
      if (key.type === "document") {
        const payload = parseDocumentBytes(bytes);
        if (!payload) {
          setDecryptError(t("restoreKeysDocumentInvalid"));
          return;
        }
        setDecryptedDocument(payload);
      } else {
        setDecrypted(bytesToText(bytes));
      }
    } catch (err) {
      console.error("[restore/keys] decrypt failed", err);
      setDecryptError(t("restoreKeyDecryptError"));
    }
  };

  const closeSelected = () => {
    setSelectedIdx(null);
    setDecrypted(null);
    setDecryptedDocument(null);
    setDecryptError(null);
    setCopied(false);
    setEditingIdx(null);
  };

  const handleCopy = async () => {
    if (list.kind !== "ready" || selectedIdx === null) return;
    const key = list.keys[selectedIdx];
    if (!decrypted) return;
    let text = decrypted;
    if (key.type === "seed12" || key.type === "seed24") {
      text = decrypted.trim().split(/\s+/).filter(Boolean).join(", ");
    }
    await Clipboard.setStringAsync(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveDocument = async () => {
    if (!decryptedDocument) return;
    try {
      const filename = safeFileName(decryptedDocument.filename);
      const path = `${FileSystem.cacheDirectory}${filename}`;
      const base64 = bytesToBase64(decryptedDocument.bytes);
      await FileSystem.writeAsStringAsync(path, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(path, {
          mimeType: decryptedDocument.mime || "application/octet-stream",
          UTI: undefined,
          dialogTitle: filename,
        });
      } else {
        Alert.alert(t("restoreKeysDocumentSavedTitle"), path);
      }
    } catch (err) {
      console.error("[restore/keys] save document failed", err);
      Alert.alert("Error", t("restoreKeysDocumentSaveError"));
    }
  };

  const handleDelete = async () => {
    if (list.kind !== "ready" || selectedIdx === null) return;
    const key = list.keys[selectedIdx];
    if (!key.createdAt) return;

    Alert.alert(
      t("keysDeleteButton"),
      t("keysDeleteConfirmText", { name: key.name || "this key" }),
      [
        { text: t("close"), style: "cancel" },
        {
          text: t("keysDeleteButton"),
          style: "destructive",
          onPress: async () => {
            const token = await loadSessionToken();
            const snapshot = await getRestoreImage();
            if (!token) {
              await clearSessionToken();
              router.replace("/");
              return;
            }
            if (!snapshot?.hash) return;
            try {
              const result = await api.deleteKey({
                token,
                imageHash: snapshot.hash,
                createdAt: key.createdAt!,
              });
              if (result.status === "success") {
                const nextKeys = list.keys.filter((_, i) => i !== selectedIdx);
                setList({ ...list, keys: nextKeys });
                closeSelected();
              }
            } catch {
              Alert.alert("Error", t("keysDeleteError"));
            }
          },
        },
      ]
    );
  };

  const handleEditStart = (idx: number) => {
    if (list.kind !== "ready" || !decrypted) return;
    const key = list.keys[idx];
    const type = key.type;
    if (type === "qrcode" || type === "document") return;
    if (type === "hex") {
      setEditHex(decrypted);
    } else if (type === "seed12" || type === "seed24") {
      const words = decrypted.trim().split(/\s+/).filter(Boolean);
      const size = type === "seed24" ? 24 : 12;
      setEditSeedSize(size);
      const padded = [...words, ...Array(size).fill("")].slice(0, size);
      setEditSeedWords(padded);
    } else {
      setEditText(decrypted);
    }
    setEditingIdx(idx);
  };

  const handleEditCancel = () => {
    setEditingIdx(null);
  };

  const handleEditHexChange = (text: string) => {
    setEditHex(text.replace(/[^0-9A-Fa-f]/g, "").slice(0, KEY_TYPE_MAX_BYTES.hex));
  };

  const handleEditSeedSizeChange = (size: 12 | 24) => {
    if (size === editSeedSize) return;
    setEditSeedSize(size);
    if (size === 12) {
      setEditSeedWords((prev) => prev.slice(0, 12));
    } else {
      setEditSeedWords((prev) => [...prev, ...Array(12).fill("")]);
    }
  };

  const handleEditSeedWordChange = (idx: number, value: string) => {
    const words = value.trim().split(/\s+/).filter(Boolean);
    if (words.length > 1) {
      if (words.length === 12 || words.length === 24) {
        const newSize = words.length as 12 | 24;
        setEditSeedSize(newSize);
        setEditSeedWords(words.map((w) => w.slice(0, SEED_WORD_MAX_CHARS)));
      } else {
        setEditSeedWords((prev) => {
          const next = [...prev];
          for (let i = 0; i < words.length && idx + i < next.length; i++) {
            next[idx + i] = words[i].slice(0, SEED_WORD_MAX_CHARS);
          }
          return next;
        });
      }
      return;
    }
    setEditSeedWords((prev) => {
      const next = [...prev];
      next[idx] = value.slice(0, SEED_WORD_MAX_CHARS);
      return next;
    });
  };

  const handleEditSave = async () => {
    if (list.kind !== "ready" || editingIdx === null) return;
    const key = list.keys[editingIdx];
    if (!key.createdAt || !imageSnapshot?.hash) return;

    const type = key.type;
    let plainValue: string;
    if (type === "hex") {
      plainValue = editHex;
    } else if (type === "seed12" || type === "seed24") {
      plainValue = editSeedWords.map((w) => w.trim()).filter(Boolean).join(" ");
    } else {
      plainValue = editText;
    }

    if (!plainValue) return;

    const token = await loadSessionToken();
    if (!token) {
      await clearSessionToken();
      router.replace("/");
      return;
    }

    setEditSaving(true);
    try {
      const bytes = textToBytes(plainValue);
      const encryptedValue = encrypt(bytes, list.capturedRGBAs);
      const result = await api.updateKey({
        token,
        imageHash: imageSnapshot.hash,
        createdAt: key.createdAt,
        name: key.name,
        encryptedValue,
      });
      if (result.status === "success") {
        const updatedKeys = [...list.keys];
        updatedKeys[editingIdx] = { ...key, encryptedValue };
        setList({ ...list, keys: updatedKeys });
        setDecrypted(plainValue);
        setEditingIdx(null);
      } else {
        Alert.alert("Error", t("restoreKeyEditError"));
      }
    } catch {
      Alert.alert("Error", t("restoreKeyEditError"));
    } finally {
      setEditSaving(false);
    }
  };

  const selectedKey =
    list.kind === "ready" && selectedIdx !== null
      ? list.keys[selectedIdx]
      : null;

  const isEditable =
    selectedKey?.type === "hex" ||
    selectedKey?.type === "seed12" ||
    selectedKey?.type === "seed24" ||
    selectedKey?.type === "text" ||
    !selectedKey?.type;

  const isCopyable = selectedKey?.type !== "document";

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <BrandingHeader />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <PageHeader
          title={t("restoreKeysPageTitle")}
          subtitle={t("restoreKeysPageDescription")}
        />

        {imageSnapshot?.thumbnailUri && (
          <View style={[styles.imageInfo, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Image
              source={{ uri: imageSnapshot.thumbnailUri }}
              style={[styles.thumbnail, { borderColor: colors.border }]}
            />
            <View style={styles.imageInfoText}>
              <Text style={[styles.imageInfoLabel, { color: colors.textLight }]}>
                {t("keysCurrentImageLabel")}
              </Text>
              <Text style={[styles.imageInfoName, { color: colors.text }]} numberOfLines={1}>
                {imageSnapshot.name || t("keysCurrentImageUnnamed")}
              </Text>
            </View>
          </View>
        )}

        {list.kind === "loading" && (
          <LoadingSpinner />
        )}
        {list.kind === "no_image" && (
          <Text style={[styles.statusText, { color: colors.textMuted }]}>{t("restoreKeysNoMatch")}</Text>
        )}
        {list.kind === "error" && (
          <Text style={[styles.errorText, { color: colors.error }]}>{t("restoreKeysError")}</Text>
        )}

        {list.kind === "ready" && (
          <>
            <Text style={[styles.countText, { color: colors.text }]}>
              {t("restoreKeysFound", { count: list.keys.length })}
            </Text>

            {list.keys.map((key, idx) => {
              const active = idx === selectedIdx;
              return (
                <View
                  key={`${key.createdAt || idx}-${key.name}`}
                  style={[
                    styles.keyCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                    active && { borderColor: colors.primary },
                  ]}
                >
                  <View style={styles.keyHeader}>
                    <View style={styles.keyInfo}>
                      <Text style={[styles.keyName, { color: colors.text }]}>
                        {key.name || "(unnamed)"}
                      </Text>
                      <View style={styles.keyMeta}>
                        {key.type && (
                          <LinearGradient
                            colors={[...gradientColors]}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={styles.typeBadge}
                          >
                            <Text style={styles.typeBadgeText}>
                              {t(TYPE_LABELS[key.type])}
                            </Text>
                          </LinearGradient>
                        )}
                        {key.createdAt && (
                          <Text style={[styles.keyDate, { color: colors.textLight }]}>
                            {new Date(key.createdAt).toLocaleDateString()}
                          </Text>
                        )}
                      </View>
                    </View>
                    <TouchableOpacity
                      onPress={() => (active ? closeSelected() : handleSelect(idx))}
                      activeOpacity={0.7}
                    >
                      {active ? (
                        <View style={[styles.hideButton, { borderColor: colors.primary, backgroundColor: colors.background }]}>
                          <Ionicons
                            name="eye-off"
                            size={18}
                            color={colors.textMuted}
                          />
                        </View>
                      ) : (
                        <LinearGradient
                          colors={[...gradientColors]}
                          style={styles.viewButton}
                        >
                          <Ionicons
                            name="eye"
                            size={18}
                            color="#FFFFFF"
                          />
                        </LinearGradient>
                      )}
                    </TouchableOpacity>
                  </View>

                  {active && editingIdx === idx && (
                    <View style={[styles.decryptedSection, { borderTopColor: colors.border }]}>
                      {key.type === "hex" && (
                        <>
                          <Text style={[styles.editHint, { color: colors.textMuted }]}>{t("keysHexHint")}</Text>
                          <TextInput
                            value={editHex}
                            onChangeText={handleEditHexChange}
                            placeholder={t("keysHexPlaceholder")}
                            placeholderTextColor={colors.textLight}
                            style={[styles.input, styles.monoInput, { borderColor: colors.border, color: colors.text, backgroundColor: colors.background }]}
                            autoCapitalize="none"
                            autoCorrect={false}
                          />
                        </>
                      )}
                      {(key.type === "seed12" || key.type === "seed24") && (
                        <>
                          <Text style={[styles.editHint, { color: colors.textMuted }]}>{t("keysSeedPasteHint")}</Text>
                          <View style={[styles.seedSizeToggle, { backgroundColor: colors.background, borderColor: colors.border }]}>
                            {([12, 24] as const).map((size) => (
                              <TouchableOpacity
                                key={size}
                                onPress={() => handleEditSeedSizeChange(size)}
                                style={[styles.seedSizeBtn, editSeedSize === size && { backgroundColor: colors.primary }]}
                                activeOpacity={0.7}
                              >
                                <Text style={[styles.seedSizeBtnText, { color: colors.textMuted }, editSeedSize === size && { color: "#FFFFFF" }]}>
                                  {size === 12 ? t("keysSeed12Tab") : t("keysSeed24Tab")}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                          <View style={styles.seedGrid}>
                            {editSeedWords.map((word, wi) => (
                              <View key={wi} style={[styles.seedWordContainer, { backgroundColor: colors.background, borderColor: colors.border }]}>
                                <Text style={[styles.seedWordNumber, { color: colors.textLight }]}>{wi + 1}.</Text>
                                <TextInput
                                  value={word}
                                  onChangeText={(v) => handleEditSeedWordChange(wi, v)}
                                  style={[styles.seedWordInput, { color: colors.text }]}
                                  autoCapitalize="none"
                                  autoCorrect={false}
                                />
                              </View>
                            ))}
                          </View>
                        </>
                      )}
                      {(key.type === "text" || !key.type) && (
                        <>
                          <Text style={[styles.editHint, { color: colors.textMuted }]}>{t("keysStringHint")}</Text>
                          <TextInput
                            value={editText}
                            onChangeText={setEditText}
                            placeholder={t("keysStringPlaceholder")}
                            placeholderTextColor={colors.textLight}
                            style={[styles.input, styles.textArea, { borderColor: colors.border, color: colors.text, backgroundColor: colors.background }]}
                            multiline
                            numberOfLines={4}
                            maxLength={KEY_TYPE_MAX_BYTES.text}
                          />
                        </>
                      )}
                      <View style={styles.editActions}>
                        <TouchableOpacity
                          onPress={handleEditCancel}
                          style={[styles.editCancelBtn, { borderColor: colors.border }]}
                          activeOpacity={0.7}
                        >
                          <Text style={[styles.editCancelText, { color: colors.textMuted }]}>{t("close")}</Text>
                        </TouchableOpacity>
                        <GradientButton
                          title={editSaving ? t("restoreKeyEditSaving") : t("restoreKeyEditSave")}
                          onPress={handleEditSave}
                          disabled={editSaving}
                          loading={editSaving}
                        />
                      </View>
                    </View>
                  )}

                  {active && editingIdx !== idx && (
                    <View style={[styles.decryptedSection, { borderTopColor: colors.border }]}>
                      {decryptError ? (
                        <Text style={[styles.errorText, { color: colors.error }]}>{decryptError}</Text>
                      ) : key.type === "qrcode" && decrypted ? (
                        <View style={[styles.qrDisplayBox, { backgroundColor: "#FFFFFF", borderColor: colors.border }]}>
                          <View style={styles.qrCodeWrapper}>
                            <QRCode
                              value={decrypted}
                              size={200}
                              backgroundColor="#FFFFFF"
                              color="#000000"
                            />
                          </View>
                          <View style={[styles.valueBox, { backgroundColor: colors.background, borderColor: colors.border, marginTop: 12, width: "100%" }]}>
                            <Text style={[styles.valueText, { color: colors.text }]} selectable>
                              {decrypted}
                            </Text>
                          </View>
                        </View>
                      ) : key.type === "document" && decryptedDocument ? (
                        <View style={[styles.docDisplayBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                          <Text style={[styles.docDisplayName, { color: colors.text }]} numberOfLines={3}>
                            {decryptedDocument.filename}
                          </Text>
                          <Text style={[styles.docDisplayMeta, { color: colors.textMuted }]}>
                            {t("restoreKeysDocumentMime")}: {decryptedDocument.mime || "application/octet-stream"}
                          </Text>
                          <Text style={[styles.docDisplayMeta, { color: colors.textMuted }]}>
                            {t("restoreKeysDocumentSize")}: {formatBytes(decryptedDocument.bytes.length)}
                          </Text>
                        </View>
                      ) : key.type === "seed12" ||
                        key.type === "seed24" ? (
                        <View style={styles.seedDisplay}>
                          {(decrypted ?? "")
                            .trim()
                            .split(/\s+/)
                            .filter(Boolean)
                            .map((word, i) => (
                              <View key={i} style={[styles.seedWord, { backgroundColor: colors.background, borderColor: colors.border }]}>
                                <Text style={[styles.seedWordNum, { color: colors.textLight }]}>
                                  {i + 1}.
                                </Text>
                                <Text style={[styles.seedWordText, { color: colors.text }]}>{word}</Text>
                              </View>
                            ))}
                        </View>
                      ) : (
                        <View style={[styles.valueBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                          <Text style={[styles.valueText, { color: colors.text }]} selectable>
                            {decrypted ?? ""}
                          </Text>
                        </View>
                      )}

                      <View style={styles.keyActions}>
                        <TouchableOpacity
                          onPress={handleDelete}
                          style={[styles.deleteBtn, { borderColor: colors.error }]}
                          activeOpacity={0.7}
                        >
                          <Ionicons
                            name="trash"
                            size={16}
                            color={colors.error}
                          />
                        </TouchableOpacity>
                        {key.type === "document" ? (
                          <TouchableOpacity
                            onPress={handleSaveDocument}
                            disabled={!decryptedDocument}
                            style={styles.docSaveBtnWrapper}
                            activeOpacity={0.85}
                          >
                            <LinearGradient
                              colors={[...gradientColors]}
                              start={{ x: 0, y: 0 }}
                              end={{ x: 1, y: 0 }}
                              style={styles.docSaveBtn}
                            >
                              <Ionicons name="download" size={16} color="#FFFFFF" />
                              <Text style={styles.docSaveText}>
                                {t("restoreKeysDownloadButton")}
                              </Text>
                            </LinearGradient>
                          </TouchableOpacity>
                        ) : (
                          <>
                            {isEditable && (
                              <TouchableOpacity
                                onPress={() => handleEditStart(idx)}
                                style={[styles.editBtn, { borderColor: colors.primary }]}
                                activeOpacity={0.7}
                              >
                                <Ionicons
                                  name="pencil"
                                  size={16}
                                  color={colors.primary}
                                />
                              </TouchableOpacity>
                            )}
                            {isCopyable && (
                              <TouchableOpacity
                                onPress={handleCopy}
                                style={[styles.copyBtn, { borderColor: colors.primary }, !isEditable && styles.copyBtnSpaced]}
                                activeOpacity={0.7}
                              >
                                <Ionicons
                                  name={copied ? "checkmark" : "copy"}
                                  size={16}
                                  color={colors.primary}
                                />
                              </TouchableOpacity>
                            )}
                          </>
                        )}
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
          </>
        )}

        <View style={styles.bottomActions}>
          <BackButton onPress={() => router.push("/restore/upload")} />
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
  statusText: {
    fontSize: 14,
    textAlign: "center",
    marginVertical: 20,
  },
  errorText: {
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
    marginVertical: 8,
  },
  countText: {
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 16,
  },
  keyCard: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  keyHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  keyInfo: {
    flex: 1,
    marginRight: 12,
  },
  keyName: {
    fontSize: 15,
    fontWeight: "600",
  },
  keyMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#FFFFFF",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  keyDate: {
    fontSize: 12,
  },
  viewButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  hideButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  decryptedSection: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  valueBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
  },
  valueText: {
    fontFamily: "monospace",
    fontSize: 13,
  },
  qrDisplayBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
  },
  qrCodeWrapper: {
    padding: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
  },
  docDisplayBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  docDisplayName: {
    fontSize: 14,
    fontWeight: "700",
  },
  docDisplayMeta: {
    fontSize: 12,
  },
  docSaveBtnWrapper: {
    marginLeft: "auto",
    borderRadius: 999,
    overflow: "hidden",
  },
  docSaveBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 6,
    borderRadius: 999,
  },
  docSaveText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  seedDisplay: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  seedWord: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 4,
  },
  seedWordNum: {
    fontSize: 11,
    fontFamily: "monospace",
  },
  seedWordText: {
    fontSize: 13,
    fontFamily: "monospace",
  },
  keyActions: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    gap: 10,
  },
  deleteBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  editBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: "auto",
  },
  copyBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  copyBtnSpaced: {
    marginLeft: "auto",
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
  editHint: {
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
  editActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    marginTop: 16,
  },
  editCancelBtn: {
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  editCancelText: {
    fontSize: 14,
    fontWeight: "600",
  },
  bottomActions: {
    alignItems: "center",
    marginTop: 24,
  },
});
