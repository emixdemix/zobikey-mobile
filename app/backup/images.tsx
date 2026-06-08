import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useRouter } from "expo-router";

import BackButton from "@/components/BackButton";
import PageHeader from "@/components/PageHeader";
import BrandingHeader from "@/components/BrandingHeader";
import { useTheme } from "@/lib/theme";
import { t } from "@/lib/i18n";
import { loadSessionToken } from "@/lib/session";
import * as api from "@/lib/api";

type KeyEntry = {
  name: string;
  type: api.KeyType | null;
  createdAt: string | null;
  editing?: boolean;
  editName?: string;
  saving?: boolean;
};

type ImageWithKeys = api.CustomerImageSummary & {
  expanded: boolean;
  keys: KeyEntry[];
  keysLoaded: boolean;
};

type ModalState = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  destructive: boolean;
  onConfirm: () => void;
};

const MODAL_INITIAL: ModalState = {
  visible: false,
  title: "",
  message: "",
  confirmLabel: "",
  destructive: false,
  onConfirm: () => {},
};

export default function ImagesScreen() {
  const router = useRouter();
  const colors = useTheme();
  const [images, setImages] = useState<ImageWithKeys[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(MODAL_INITIAL);

  const fetchImages = async () => {
    const token = await loadSessionToken();
    if (!token) return;

    const [imagesRes, keysRes] = await Promise.all([
      api.getCustomerImages(token),
      api.getCustomerKeys(token),
    ]);

    if (imagesRes.status !== "success") return;

    const groups = keysRes.status === "success" ? keysRes.groups : [];

    setImages(
      imagesRes.images.map((img) => {
        const group = groups.find((g) => g.imageHash === img.hash);
        return {
          ...img,
          expanded: false,
          keys: group?.keys ?? [],
          keysLoaded: true,
        };
      }),
    );
    setLoading(false);
  };

  useEffect(() => {
    fetchImages();
  }, []);

  const toggleExpand = (hash: string) => {
    setImages((prev) =>
      prev.map((img) =>
        img.hash === hash ? { ...img, expanded: !img.expanded } : img,
      ),
    );
  };

  const handleDeleteKey = (imageHash: string, key: { name: string; createdAt: string | null }) => {
    if (!key.createdAt) return;
    setModal({
      visible: true,
      title: t("imagesDeleteKeyTitle"),
      message: t("imagesDeleteKeyMessage", { name: key.name }),
      confirmLabel: t("imagesDeleteButton"),
      destructive: true,
      onConfirm: async () => {
        setModal(MODAL_INITIAL);
        const token = await loadSessionToken();
        if (!token) return;
        const result = await api.deleteKey({ token, imageHash, createdAt: key.createdAt! });
        if (result.status === "success") {
          setImages((prev) =>
            prev.map((img) =>
              img.hash === imageHash
                ? {
                    ...img,
                    keys: img.keys.filter((k) => k.createdAt !== key.createdAt),
                    keysCount: img.keysCount - 1,
                  }
                : img,
            ),
          );
        }
      },
    });
  };

  const handleDeleteImage = (image: ImageWithKeys) => {
    const message =
      image.keysCount > 0
        ? t("imagesDeleteImageWarning", { count: String(image.keysCount) })
        : t("imagesDeleteImageConfirm");

    setModal({
      visible: true,
      title: t("imagesDeleteImageTitle"),
      message,
      confirmLabel: t("imagesDeleteButton"),
      destructive: true,
      onConfirm: async () => {
        setModal(MODAL_INITIAL);
        setDeleting(image.hash);
        const token = await loadSessionToken();
        if (!token) {
          setDeleting(null);
          return;
        }
        const result = await api.deleteImage(token, image.hash);
        if (result.status === "success") {
          setImages((prev) => prev.filter((img) => img.hash !== image.hash));
        }
        setDeleting(null);
      },
    });
  };

  const startEditing = (imageHash: string, createdAt: string | null) => {
    if (!createdAt) return;
    setImages((prev) =>
      prev.map((img) =>
        img.hash === imageHash
          ? {
              ...img,
              keys: img.keys.map((k) =>
                k.createdAt === createdAt
                  ? { ...k, editing: true, editName: k.name }
                  : k,
              ),
            }
          : img,
      ),
    );
  };

  const cancelEditing = (imageHash: string, createdAt: string | null) => {
    if (!createdAt) return;
    setImages((prev) =>
      prev.map((img) =>
        img.hash === imageHash
          ? {
              ...img,
              keys: img.keys.map((k) =>
                k.createdAt === createdAt
                  ? { ...k, editing: false, editName: undefined }
                  : k,
              ),
            }
          : img,
      ),
    );
  };

  const updateEditName = (imageHash: string, createdAt: string | null, value: string) => {
    if (!createdAt) return;
    setImages((prev) =>
      prev.map((img) =>
        img.hash === imageHash
          ? {
              ...img,
              keys: img.keys.map((k) =>
                k.createdAt === createdAt ? { ...k, editName: value } : k,
              ),
            }
          : img,
      ),
    );
  };

  const saveKeyName = async (imageHash: string, key: KeyEntry) => {
    if (!key.createdAt || !key.editName?.trim()) return;
    const newName = key.editName.trim();
    if (newName === key.name) {
      cancelEditing(imageHash, key.createdAt);
      return;
    }

    setImages((prev) =>
      prev.map((img) =>
        img.hash === imageHash
          ? {
              ...img,
              keys: img.keys.map((k) =>
                k.createdAt === key.createdAt ? { ...k, saving: true } : k,
              ),
            }
          : img,
      ),
    );

    const token = await loadSessionToken();
    if (!token) return;

    const keysRes = await api.getKeysByImageHash(token, imageHash);
    if (keysRes.status !== "success") {
      setModal({ visible: true, title: t("imagesTitle"), message: t("imagesEditError"), confirmLabel: t("close"), destructive: false, onConfirm: () => setModal(MODAL_INITIAL) });
      cancelEditing(imageHash, key.createdAt);
      return;
    }

    const fullKey = keysRes.keys.find((k) => k.createdAt === key.createdAt);
    if (!fullKey) {
      setModal({ visible: true, title: t("imagesTitle"), message: t("imagesEditError"), confirmLabel: t("close"), destructive: false, onConfirm: () => setModal(MODAL_INITIAL) });
      cancelEditing(imageHash, key.createdAt);
      return;
    }

    const result = await api.updateKey({
      token,
      imageHash,
      createdAt: key.createdAt,
      name: newName,
      encryptedValue: fullKey.encryptedValue,
    });

    if (result.status === "success") {
      setImages((prev) =>
        prev.map((img) =>
          img.hash === imageHash
            ? {
                ...img,
                keys: img.keys.map((k) =>
                  k.createdAt === key.createdAt
                    ? { ...k, name: newName, editing: false, editName: undefined, saving: false }
                    : k,
                ),
              }
            : img,
        ),
      );
    } else {
      setModal({ visible: true, title: t("imagesTitle"), message: t("imagesEditError"), confirmLabel: t("close"), destructive: false, onConfirm: () => setModal(MODAL_INITIAL) });
      setImages((prev) =>
        prev.map((img) =>
          img.hash === imageHash
            ? {
                ...img,
                keys: img.keys.map((k) =>
                  k.createdAt === key.createdAt ? { ...k, saving: false } : k,
                ),
              }
            : img,
        ),
      );
    }
  };

  const formatDate = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <BrandingHeader />
        <View style={styles.centered}>
          <LoadingSpinner />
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
        <PageHeader
          title={t("imagesTitle")}
          subtitle={t("imagesDescription")}
        />

        {images.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            {t("settingsNoImages")}
          </Text>
        ) : (
          images.map((image) => (
            <View
              key={image.hash}
              style={[styles.imageCard, { borderColor: colors.border }]}
            >
              <TouchableOpacity
                onPress={() => toggleExpand(image.hash)}
                activeOpacity={0.7}
                style={styles.imageHeader}
              >
                <View style={styles.imageInfo}>
                  <Text style={[styles.imageName, { color: colors.text }]}>
                    {image.name}
                  </Text>
                  <Text style={[styles.imageMeta, { color: colors.textMuted }]}>
                    {t("settingsImageKeys", { count: String(image.keysCount) })}
                    {image.registeredAt ? ` · ${formatDate(image.registeredAt)}` : ""}
                  </Text>
                </View>
                <Text style={[styles.chevron, { color: colors.textMuted }]}>
                  {image.expanded ? "▼" : "▶"}
                </Text>
              </TouchableOpacity>

              {image.expanded && (
                <View style={styles.expandedContent}>
                  {image.keys.length === 0 ? (
                    <Text style={[styles.noKeysText, { color: colors.textMuted }]}>
                      {t("settingsNoKeys")}
                    </Text>
                  ) : (
                    image.keys.map((key, idx) => (
                      <View
                        key={key.createdAt ?? idx}
                        style={[styles.keyRow, { borderTopColor: colors.border }]}
                      >
                        <View style={styles.keyInfo}>
                          {key.editing ? (
                            <TextInput
                              value={key.editName}
                              onChangeText={(v) => updateEditName(image.hash, key.createdAt, v)}
                              autoFocus
                              style={[
                                styles.editInput,
                                { color: colors.text, borderColor: colors.primary, backgroundColor: colors.surface },
                              ]}
                            />
                          ) : (
                            <Text style={[styles.keyName, { color: colors.text }]}>
                              {key.name}
                            </Text>
                          )}
                          {key.type && !key.editing && (
                            <Text style={[styles.keyType, { color: colors.textMuted }]}>
                              {t(
                                key.type === "hex"
                                  ? "keysListTypeHex"
                                  : key.type === "seed12"
                                    ? "keysListTypeSeed12"
                                    : key.type === "seed24"
                                      ? "keysListTypeSeed24"
                                      : "keysListTypeText",
                              )}
                            </Text>
                          )}
                        </View>
                        <View style={styles.keyActions}>
                          {key.editing ? (
                            <>
                              <TouchableOpacity
                                onPress={() => cancelEditing(image.hash, key.createdAt)}
                                activeOpacity={0.7}
                                disabled={key.saving}
                                style={[styles.editActionBtn, { backgroundColor: colors.border + "44" }]}
                              >
                                <Text style={[styles.editActionText, { color: colors.textMuted }]}>
                                  {t("close")}
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => saveKeyName(image.hash, key)}
                                activeOpacity={0.7}
                                disabled={key.saving}
                                style={[styles.editActionBtn, { backgroundColor: colors.primary + "18" }]}
                              >
                                {key.saving ? (
                                  <ActivityIndicator color={colors.primary} size="small" />
                                ) : (
                                  <Text style={[styles.editActionText, { color: colors.primary }]}>
                                    {t("imagesEditSave")}
                                  </Text>
                                )}
                              </TouchableOpacity>
                            </>
                          ) : (
                            <>
                              <TouchableOpacity
                                onPress={() => handleDeleteKey(image.hash, key)}
                                activeOpacity={0.7}
                                style={[styles.deleteKeyBtn, { backgroundColor: colors.error + "18" }]}
                              >
                                <Text style={[styles.deleteKeyText, { color: colors.error }]}>
                                  {t("imagesDeleteButton")}
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => startEditing(image.hash, key.createdAt)}
                                activeOpacity={0.7}
                                style={[styles.editKeyBtn, { backgroundColor: colors.primary + "18" }]}
                              >
                                <Text style={[styles.editKeyText, { color: colors.primary }]}>
                                  {t("imagesEditButton")}
                                </Text>
                              </TouchableOpacity>
                            </>
                          )}
                        </View>
                      </View>
                    ))
                  )}

                  <TouchableOpacity
                    onPress={() => handleDeleteImage(image)}
                    activeOpacity={0.7}
                    disabled={deleting === image.hash}
                    style={[styles.deleteImageBtn, { borderColor: colors.error }]}
                  >
                    {deleting === image.hash ? (
                      <ActivityIndicator color={colors.error} size="small" />
                    ) : (
                      <Text style={[styles.deleteImageText, { color: colors.error }]}>
                        {t("imagesDeleteImageButton")}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ))
        )}

        <View style={styles.actions}>
          <BackButton onPress={() => router.back()} />
        </View>
      </ScrollView>

      <Modal
        visible={modal.visible}
        transparent
        animationType="fade"
        onRequestClose={() => setModal(MODAL_INITIAL)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {modal.title}
            </Text>
            <Text style={[styles.modalMessage, { color: colors.textMuted }]}>
              {modal.message}
            </Text>
            <View style={styles.modalActions}>
              {modal.destructive && (
                <TouchableOpacity
                  onPress={() => setModal(MODAL_INITIAL)}
                  activeOpacity={0.7}
                  style={[styles.modalBtn, { backgroundColor: colors.border + "44" }]}
                >
                  <Text style={[styles.modalBtnText, { color: colors.textMuted }]}>
                    {t("close")}
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={modal.onConfirm}
                activeOpacity={0.7}
                style={[
                  styles.modalBtn,
                  { backgroundColor: modal.destructive ? colors.error + "18" : colors.primary + "18" },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: modal.destructive ? colors.error : colors.primary }]}>
                  {modal.confirmLabel}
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
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    padding: 24,
    paddingTop: 40,
  },
  emptyText: {
    fontSize: 14,
    textAlign: "center",
    marginTop: 24,
  },
  imageCard: {
    borderWidth: 1,
    borderRadius: 16,
    marginBottom: 16,
    overflow: "hidden",
  },
  imageHeader: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
  },
  imageInfo: {
    flex: 1,
  },
  imageName: {
    fontSize: 15,
    fontWeight: "600",
  },
  imageMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  chevron: {
    fontSize: 12,
    marginLeft: 8,
  },
  expandedContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  noKeysText: {
    fontSize: 13,
    marginBottom: 12,
  },
  keyRow: {
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  keyInfo: {
    marginBottom: 8,
  },
  keyName: {
    fontSize: 14,
  },
  keyType: {
    fontSize: 11,
    marginTop: 2,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  editInput: {
    fontSize: 14,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 1,
    borderRadius: 6,
  },
  keyActions: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  editKeyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  editKeyText: {
    fontSize: 12,
    fontWeight: "600",
  },
  editActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    minWidth: 44,
    alignItems: "center",
  },
  editActionText: {
    fontSize: 12,
    fontWeight: "600",
  },
  deleteKeyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  deleteKeyText: {
    fontSize: 12,
    fontWeight: "600",
  },
  deleteImageBtn: {
    marginTop: 24,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
  },
  deleteImageText: {
    fontSize: 13,
    fontWeight: "600",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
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
