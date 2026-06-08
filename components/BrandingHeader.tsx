import React, { useEffect, useRef, useState } from "react";
import { View, Image, Text, StyleSheet, Animated, Easing } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme, brandingLineColors } from "@/lib/theme";

const ANIMATION_DURATION_MS = 3500;

export default function BrandingHeader() {
  const colors = useTheme();
  const [lineWidth, setLineWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (lineWidth <= 0) return;
    translateX.setValue(-lineWidth);
    const loop = Animated.loop(
      Animated.timing(translateX, {
        toValue: 0,
        duration: ANIMATION_DURATION_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [lineWidth, translateX]);

  // Colors are repeated so the cycle is seamless: at translateX=0 the visible
  // window shows the first half (w, p, w), at translateX=-lineWidth it shows
  // the second half (w, p, w). Same visual, so the loop has no jump.
  const [c1, c2] = brandingLineColors;
  const cycledColors = [c1, c2, c1, c2, c1] as const;

  return (
    <View style={styles.wrapper}>
      <View style={styles.container}>
        <Image
          source={require("@/assets/icon.png")}
          style={styles.logo}
          resizeMode="contain"
        />
        <Text style={[styles.slogan, { color: colors.textMuted }]}>
          Your decentralized trusted storage.
        </Text>
      </View>
      <View
        style={styles.lineMask}
        onLayout={(e) => setLineWidth(e.nativeEvent.layout.width)}
      >
        {lineWidth > 0 && (
          <Animated.View
            style={{
              width: lineWidth * 2,
              height: "100%",
              transform: [{ translateX }],
            }}
          >
            <LinearGradient
              colors={[...cycledColors]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
  },
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  logo: {
    width: 64,
    height: 64,
  },
  slogan: {
    fontSize: 16,
    fontWeight: "500",
    flex: 1,
  },
  lineMask: {
    height: 2,
    borderRadius: 1,
    overflow: "hidden",
  },
});
