import React, { useEffect } from 'react';
import { Pressable, PressableProps, ViewStyle } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withRepeat,
  withSequence,
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
} from 'react-native-reanimated';

const AnimatedPressableRN = Animated.createAnimatedComponent(Pressable);

type APBProps = PressableProps & { style?: ViewStyle | ViewStyle[]; children?: React.ReactNode };

export function AnimatedPressable({ children, style, onPressIn, onPressOut, ...rest }: APBProps) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressableRN
      {...rest}
      onPressIn={(e) => { scale.value = withSpring(0.96, { damping: 18, stiffness: 320 }); onPressIn?.(e); }}
      onPressOut={(e) => { scale.value = withSpring(1, { damping: 18, stiffness: 320 }); onPressOut?.(e); }}
      style={[style, animStyle]}
    >
      {children}
    </AnimatedPressableRN>
  );
}

export function FadeView({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: any }) {
  return <Animated.View entering={FadeInUp.delay(delay).duration(420)} style={style}>{children}</Animated.View>;
}

export function FadeIntoView({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: any }) {
  return <Animated.View entering={FadeIn.delay(delay).duration(380)} style={style}>{children}</Animated.View>;
}

export function StaggerItem({ children, index, style }: { children: React.ReactNode; index: number; style?: any }) {
  return (
    <Animated.View entering={FadeInDown.delay(index * 70).duration(380).springify().damping(16)} style={style}>
      {children}
    </Animated.View>
  );
}

export function Pulse({ children, active = true, style }: { children: React.ReactNode; active?: boolean; style?: any }) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (active) {
      scale.value = withRepeat(withSequence(withTiming(1.06, { duration: 700, easing: Easing.inOut(Easing.ease) }), withTiming(1, { duration: 700, easing: Easing.inOut(Easing.ease) })), -1, false);
      opacity.value = withRepeat(withSequence(withTiming(0.7, { duration: 700 }), withTiming(1, { duration: 700 })), -1, false);
    } else {
      scale.value = withTiming(1);
      opacity.value = withTiming(1);
    }
  }, [active]);
  const styleA = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }], opacity: opacity.value }));
  return <Animated.View style={[style, styleA]}>{children}</Animated.View>;
}

export function StarBurst({ filled, size = 36, color }: { filled: boolean; size?: number; color: string }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (filled) {
      scale.value = withSequence(
        withSpring(1.35, { damping: 8, stiffness: 220 }),
        withSpring(1, { damping: 10, stiffness: 220 })
      );
    }
  }, [filled]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={a} />;
}

export { Animated };
