import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Image,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from "react-native";
import * as WebBrowser from "expo-web-browser";
import { useRouter } from "expo-router";

import * as ImagePicker from "expo-image-picker";
import GradientButton from "@/components/GradientButton";
import OutlineButton from "@/components/OutlineButton";
import BackButton from "@/components/BackButton";
import PageHeader from "@/components/PageHeader";
import BrandingHeader from "@/components/BrandingHeader";
import LoadingSpinner from "@/components/LoadingSpinner";
import UpgradeModal from "@/components/UpgradeModal";
import { useTheme } from "@/lib/theme";
import { t } from "@/lib/i18n";
import {
  loadSessionToken,
  saveBackupImage,
  clearSessionToken,
} from "@/lib/session";
import { readFileBytes, hashBytes } from "@/lib/imageProcessing";
import { selectRandomOffsets } from "@/lib/imageCoords";
import { captureRGBAs } from "@/lib/imageCipher";
import * as api from "@/lib/api";
import { canRegisterAnotherImage, type Plan } from "@/lib/plans";
import { buildSignedUpgradeUrl } from "@/lib/signedUrl";

export default function BackupUploadScreen() {
  const router = useRouter();
  const colors = useTheme();
  const [name, setName] = useState("");
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [fileBytes, setFileBytes] = useState<Uint8Array | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const [hashing, setHashing] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{
    name: string;
    offsets: number[];
  } | null>(null);
  const [quota, setQuota] = useState<{
    plan: Plan;
    imagesCount: number;
  } | null>(null);
  const [upgradeMessage, setUpgradeMessage] = useState<string | null>(null);

  const handleUpgrade = async () => {
    setUpgradeMessage(null);
    const url = await buildSignedUpgradeUrl("/backup/upgrade");
    if (url) {
      await WebBrowser.openAuthSessionAsync(url, "zobiki://");
      await WebBrowser.coolDownAsync();
    }
  };

  useEffect(() => {
    loadSessionToken().then((token) => {
      if (!token) return;
      api.getBackupQuota(token).then((result) => {
        if (result.status === "success") {
          setQuota({ plan: result.plan, imagesCount: result.imagesCount });
        }
      });
    });
  }, []);

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 1,
      allowsEditing: false,
    });

    if (result.canceled || !result.assets?.[0]) return;

    const asset = result.assets[0];
    if (
      asset.mimeType &&
      asset.mimeType !== "image/png" &&
      asset.mimeType !== "image/jpeg"
    ) {
      setError(t("uploadInvalidFormat"));
      return;
    }

    setError(null);
    setImageUri(asset.uri);
    setDuplicate(null);
    setHash(null);
    setFileBytes(null);
    setHashing(true);

    try {
      const bytes = await readFileBytes(asset.uri);
      setFileBytes(bytes);
      const computedHash = await hashBytes(bytes);
      setHash(computedHash);

      const token = await loadSessionToken();
      if (token) {
        const details = await api.getImageDetails(token, computedHash);
        if (details.status === "found") {
          setDuplicate({ name: details.name, offsets: details.offsets });
          setName(details.name);
        }
      }
    } catch (err) {
      console.error("[backup/upload] hash failed", err);
      setError(t("uploadHashError"));
    } finally {
      setHashing(false);
    }
  };

  const handleContinue = async () => {
    if (!imageUri || !hash || !fileBytes) return;
    const trimmedName = name.trim();
    if (!duplicate && !trimmedName) {
      setError(t("uploadImageNameRequired"));
      return;
    }

    const token = await loadSessionToken();
    if (!token) {
      await clearSessionToken();
      router.replace("/");
      return;
    }

    setProcessing(true);
    setError(null);

    try {
      if (duplicate) {
        const capturedRGBAs = captureRGBAs(fileBytes, duplicate.offsets);
        await saveBackupImage({
          hash,
          offsets: duplicate.offsets,
          capturedRGBAs,
          name: duplicate.name,
          thumbnailUri: imageUri,
        });
      } else {
        if (quota && !canRegisterAnotherImage(quota.plan, quota.imagesCount)) {
          setUpgradeMessage(t("upgradeModalImageMessage"));
          setProcessing(false);
          return;
        }

        const offsets = selectRandomOffsets(fileBytes.length);

        const result = await api.registerImage({
          token,
          imageHash: hash,
          imageOffsets: offsets,
          name: trimmedName,
        });

        if (result.status === "unauthorized") {
          await clearSessionToken();
          router.replace("/");
          return;
        }
        if (result.status === "plan_limit") {
          setUpgradeMessage(t("upgradeModalImageMessage"));
          setProcessing(false);
          return;
        }
        if (result.status !== "success") {
          setError(t("uploadRegisterFailed"));
          setProcessing(false);
          return;
        }

        const capturedRGBAs = captureRGBAs(fileBytes, offsets);
        await saveBackupImage({
          hash,
          offsets,
          capturedRGBAs,
          name: trimmedName,
          thumbnailUri: imageUri,
        });
      }

      router.push("/backup/keys");
    } catch (err) {
      setError(t("uploadRegisterFailed"));
    } finally {
      setProcessing(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <BrandingHeader />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <PageHeader
          title={t("uploadTitle")}
          subtitle={t("uploadDescription")}
        />

        <View style={styles.nameSection}>
          <Text style={[styles.label, { color: colors.text }]}>{t("uploadImageName")}</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t("uploadImageNamePlaceholder")}
            placeholderTextColor={colors.textLight}
            editable={!duplicate}
            style={[
              styles.nameInput,
              { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface },
              duplicate && styles.inputDisabled,
            ]}
          />
          <Text style={[styles.nameHint, { color: colors.textLight }]}>{t("uploadImageNameHint")}</Text>
        </View>

        <View style={styles.uploadSection}>
          <OutlineButton title={t("uploadChooseFile")} onPress={pickImage} />

          {imageUri && (
            <Image source={{ uri: imageUri }} style={[styles.preview, { borderColor: colors.border, backgroundColor: colors.surface }]} />
          )}

          {hashing && (
            <LoadingSpinner size={32} />
          )}

          {hash && (
            <View style={styles.hashSection}>
              <Text style={[styles.hashLabel, { color: colors.textLight }]}>{t("imageHashLabel")}</Text>
              <Text style={[styles.hashValue, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }]} numberOfLines={3}>
                {hash}
              </Text>
            </View>
          )}

          {duplicate && (
            <View style={[styles.duplicateBox, { borderColor: colors.primary + "66" }]}>
              <Text style={[styles.duplicateTitle, { color: colors.text }]}>
                {t("uploadDuplicateTitle")}
              </Text>
              <Text style={[styles.duplicateBody, { color: colors.textMuted }]}>
                {t("uploadDuplicateBody", { name: duplicate.name })}
              </Text>
            </View>
          )}

          {error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}
        </View>

        <TouchableOpacity
          onPress={() => router.push("/backup/images")}
          activeOpacity={0.7}
          style={styles.viewAllLink}
        >
          <Text style={[styles.viewAllText, { color: colors.primary }]}>
            {t("imagesViewAll")}
          </Text>
        </TouchableOpacity>

        <View style={styles.actions}>
          <BackButton onPress={() => router.push("/")} />
          <GradientButton
            title={processing ? t("uploadProcessing") : t("continue")}
            onPress={handleContinue}
            disabled={!imageUri || hashing || (!name.trim() && !duplicate)}
            loading={processing}
          />
        </View>
      </ScrollView>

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
  },
  nameSection: {
    marginBottom: 24,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 8,
  },
  nameInput: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: 8,
    fontSize: 16,
  },
  inputDisabled: {
    opacity: 0.6,
  },
  nameHint: {
    marginTop: 6,
    fontSize: 12,
  },
  uploadSection: {
    alignItems: "center",
    gap: 16,
    marginBottom: 32,
  },
  preview: {
    width: 180,
    height: 180,
    borderRadius: 12,
    borderWidth: 1,
  },
  hashSection: {
    width: "100%",
  },
  hashLabel: {
    fontSize: 11,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  hashValue: {
    fontFamily: "monospace",
    fontSize: 11,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  duplicateBox: {
    width: "100%",
    borderWidth: 2,
    borderRadius: 16,
    padding: 16,
  },
  duplicateTitle: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 4,
  },
  duplicateBody: {
    fontSize: 13,
  },
  error: {
    fontWeight: "600",
    textAlign: "center",
    fontSize: 14,
  },
  viewAllLink: {
    alignItems: "center",
    marginBottom: 24,
  },
  viewAllText: {
    fontSize: 14,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
});
