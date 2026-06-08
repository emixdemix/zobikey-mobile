import React from "react";
import { TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTheme } from "@/lib/theme";

type Props = {
  onPress?: () => void;
};

export default function BackButton({ onPress }: Props) {
  const router = useRouter();
  const colors = useTheme();

  return (
    <TouchableOpacity
      onPress={onPress || (() => router.back())}
      style={[
        styles.button,
        { borderColor: colors.primary, backgroundColor: colors.background },
      ]}
      activeOpacity={0.7}
    >
      <Ionicons name="arrow-back" size={20} color={colors.primary} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
