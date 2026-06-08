import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  Image,
  StyleSheet,
  ScrollView,
} from "react-native";
import { useRouter } from "expo-router";

import * as ImagePicker from "expo-image-picker";
import GradientButton from "@/components/GradientButton";
import OutlineButton from "@/components/OutlineButton";
import BackButton from "@/components/BackButton";
import PageHeader from "@/components/PageHeader";
import BrandingHeader from "@/components/BrandingHeader";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useTheme } from "@/lib/theme";
import { t } from "@/lib/i18n";
import { loadSessionToken, clearSessionToken, saveRestoreImage } from "@/lib/session";
import { readFileBytes, hashBytes } from "@/lib/imageProcessing";
import { captureRGBAs } from "@/lib/imageCipher";
import * as api from "@/lib/api";

export default function RestoreUploadScreen() {
  const router = useRouter();
  const colors = useTheme();
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [fileBytes, setFileBytes] = useState<Uint8Array | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const [hashing, setHashing] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readyState, setReadyState] = useState<"loading" | "ready" | "no_keys" | "error">("loading");

  useEffect(() => {
    loadSessionToken().then((token) => {
      if (!token) {
        router.replace("/");
        return;
      }
      api.checkRestoreReady(token).then(async (result) => {
        if (result.status === "ready") setReadyState("ready");
        else if (result.status === "no_keys") setReadyState("no_keys");
        else if (result.status === "invalid") {
          await clearSessionToken();
          router.replace("/");
        } else setReadyState("error");
      }).catch(() => setReadyState("error"));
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
    setHash(null);
    setFileBytes(null);
    setHashing(true);

    try {
      const bytes = await readFileBytes(asset.uri);
      setFileBytes(bytes);
      const computedHash = await hashBytes(bytes);
      setHash(computedHash);
    } catch {
      setError(t("uploadHashError"));
    } finally {
      setHashing(false);
    }
  };

  const handleContinue = async () => {
    if (!imageUri || !hash || !fileBytes) return;
    setProcessing(true);
    setError(null);
    try {
      const token = await loadSessionToken();
      if (!token) {
        await clearSessionToken();
        router.replace("/");
        return;
      }

      const details = await api.getImageDetails(token, hash);
      if (details.status === "unauthorized") {
        await clearSessionToken();
        router.replace("/");
        return;
      }
      if (details.status !== "found") {
        setError(t("restoreKeysNoMatch"));
        return;
      }

      const capturedRGBAs = captureRGBAs(fileBytes, details.offsets);
      await saveRestoreImage({
        hash,
        offsets: details.offsets,
        capturedRGBAs,
        name: details.name || "Restore image",
        thumbnailUri: imageUri,
      });
      router.push("/restore/keys");
    } catch {
      setError(t("uploadHashError"));
    } finally {
      setProcessing(false);
    }
  };

  if (readyState === "loading") {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <BrandingHeader />
        <View style={styles.centerContent}>
          <LoadingSpinner />
        </View>
      </View>
    );
  }

  if (readyState === "no_keys") {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <BrandingHeader />
        <View style={styles.centerContent}>
          <View style={[styles.noKeysBox, { borderColor: colors.primary + "66" }]}>
            <Text style={[styles.noKeysTitle, { color: colors.text }]}>{t("restoreNoKeysTitle")}</Text>
            <Text style={[styles.noKeysMessage, { color: colors.textMuted }]}>{t("restoreNoKeysMessage")}</Text>
            <GradientButton
              title={t("restoreNoKeysCTA")}
              onPress={() => router.replace("/backup")}
            />
          </View>
        </View>
      </View>
    );
  }

  if (readyState === "error") {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <BrandingHeader />
        <View style={styles.centerContent}>
          <Text style={[styles.errorText, { color: colors.error }]}>{t("restoreKeysError")}</Text>
          <BackButton onPress={() => router.push("/")} />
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
          title={t("uploadTitle")}
          subtitle={t("uploadDescription")}
        />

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

          {error && <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>}
        </View>

        <View style={styles.actions}>
          <BackButton onPress={() => router.push("/")} />
          <GradientButton
            title={processing ? t("uploadProcessing") : t("continue")}
            onPress={handleContinue}
            disabled={!imageUri || hashing}
            loading={processing}
          />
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
  },
  centerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  noKeysBox: {
    borderWidth: 2,
    borderRadius: 16,
    padding: 24,
    alignItems: "center",
    gap: 12,
  },
  noKeysTitle: {
    fontSize: 16,
    fontWeight: "600",
  },
  noKeysMessage: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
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
  errorText: {
    fontWeight: "600",
    textAlign: "center",
    fontSize: 14,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
});
