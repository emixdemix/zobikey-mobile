import React, { useEffect, useRef } from "react";
import { View, Image, Animated, StyleSheet, Dimensions } from "react-native";
import { useTheme } from "@/lib/theme";

const { width, height } = Dimensions.get("window");
const LOGO_SIZE = 80;
const DURATION = 2000;

export default function SplashScreen({ onFinish }: { onFinish: () => void }) {
  const colors = useTheme();
  const rotation = useRef(new Animated.Value(0)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.6)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(rotation, {
        toValue: 1,
        duration: DURATION,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(translateX, {
          toValue: width * 0.25,
          duration: DURATION * 0.25,
          useNativeDriver: true,
        }),
        Animated.timing(translateX, {
          toValue: -width * 0.2,
          duration: DURATION * 0.25,
          useNativeDriver: true,
        }),
        Animated.timing(translateX, {
          toValue: width * 0.15,
          duration: DURATION * 0.25,
          useNativeDriver: true,
        }),
        Animated.timing(translateX, {
          toValue: 0,
          duration: DURATION * 0.25,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(translateY, {
          toValue: -height * 0.12,
          duration: DURATION * 0.3,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: height * 0.1,
          duration: DURATION * 0.3,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: -height * 0.05,
          duration: DURATION * 0.2,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: DURATION * 0.2,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.2,
          duration: DURATION * 0.5,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: DURATION * 0.5,
          useNativeDriver: true,
        }),
      ]),
    ]).start(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 400,
        useNativeDriver: true,
      }).start(onFinish);
    });
  }, []);

  const spin = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <Animated.View
      style={[
        styles.container,
        { backgroundColor: colors.background, opacity },
      ]}
    >
      <Animated.View
        style={{
          transform: [
            { translateX },
            { translateY },
            { rotate: spin },
            { scale },
          ],
        }}
      >
        <Image
          source={require("@/assets/icon.png")}
          style={styles.logo}
          resizeMode="contain"
        />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 999,
  },
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
  },
});
