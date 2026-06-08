import React, { createContext, useContext } from "react";
import { useColorScheme } from "react-native";

export type Colors = {
  primary: string;
  primaryDark: string;
  white: string;
  background: string;
  text: string;
  textMuted: string;
  textLight: string;
  border: string;
  surface: string;
  error: string;
  success: string;
  warning: string;
  successBg: string;
  successBorder: string;
};

const lightColors: Colors = {
  primary: "#CC00FF",
  primaryDark: "#6E14B9",
  white: "#FFFFFF",
  background: "#ffe0ff",
  text: "#1a1a1a",
  textMuted: "#898989",
  textLight: "#a0a0a0",
  border: "#e0e0e0",
  surface: "#f9f9f9",
  error: "#dc2626",
  success: "#16a34a",
  warning: "#d97706",
  successBg: "#f0fdf4",
  successBorder: "#bbf7d0",
};

const darkColors: Colors = {
  primary: "#D94FFF",
  primaryDark: "#9B3FE0",
  white: "#FFFFFF",
  background: "#121212",
  text: "#f0f0f0",
  textMuted: "#a0a0a0",
  textLight: "#787878",
  border: "#2e2e2e",
  surface: "#1e1e1e",
  error: "#f87171",
  success: "#4ade80",
  warning: "#fbbf24",
  successBg: "#052e16",
  successBorder: "#166534",
};

export const gradientColors = [
  lightColors.primaryDark,
  lightColors.primary,
] as const;

export const brandingLineColors = [
  lightColors.white,
  lightColors.primaryDark,
] as const;

const ThemeContext = createContext<Colors>(lightColors);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme();
  const colors = scheme === "dark" ? darkColors : lightColors;
  return React.createElement(
    ThemeContext.Provider,
    { value: colors },
    children,
  );
}

export function useTheme(): Colors {
  return useContext(ThemeContext);
}

export const colors = lightColors;
