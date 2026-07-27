import React, { useRef, useState } from "react";
import { View, TextInput, StyleSheet } from "react-native";
import { useTheme } from "@/lib/theme";

type Props = {
  length?: number;
  onComplete: (code: string) => void;
};

export default function OtpInput({ length = 6, onComplete }: Props) {
  const colors = useTheme();
  const [values, setValues] = useState<string[]>(Array(length).fill(""));
  const refs = useRef<(TextInput | null)[]>([]);

  const handleChange = (index: number, value: string) => {
    const digits = value.replace(/\D/g, "");
    if (!digits && value.length > 0) return;

    const next = [...values];

    if (digits.length > 1) {
      for (let i = 0; i < digits.length && index + i < length; i++) {
        next[index + i] = digits[i];
      }
      const focusIdx = Math.min(index + digits.length, length - 1);
      setValues(next);
      refs.current[focusIdx]?.focus();
      if (next.every((v) => v.length === 1)) {
        onComplete(next.join(""));
      }
      return;
    }

    next[index] = digits.slice(-1);
    setValues(next);

    if (digits && index < length - 1) {
      refs.current[index + 1]?.focus();
    }

    if (next.every((v) => v.length === 1)) {
      onComplete(next.join(""));
    }
  };

  const handleKeyPress = (index: number, key: string) => {
    if (key === "Backspace" && !values[index] && index > 0) {
      refs.current[index - 1]?.focus();
    }
  };

  return (
    <View style={styles.container}>
      {values.map((digit, i) => (
        <TextInput
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={digit}
          onChangeText={(v) => handleChange(i, v)}
          onKeyPress={({ nativeEvent }) => handleKeyPress(i, nativeEvent.key)}
          keyboardType="number-pad"
          maxLength={length}
          style={[styles.input, { borderColor: colors.primary, color: colors.text }]}
          selectTextOnFocus
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
  },
  input: {
    width: 44,
    height: 52,
    borderWidth: 2,
    borderRadius: 8,
    textAlign: "center",
    fontSize: 20,
    fontWeight: "700",
  },
});
