import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C } from './theme';

/**
 * Cross-platform screen header with a guaranteed back button.
 * Works identically on iOS, Android and web (the native Expo Router stack
 * header was occasionally invisible behind iOS notches in Expo Go, so we
 * render our own header and disable the navigator header).
 */
export default function ScreenHeader({
  title,
  subtitle,
  rightAction,
}: {
  title: string;
  subtitle?: string;
  rightAction?: { icon: any; onPress: () => void; testID?: string };
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const goBack = () => {
    try {
      // @ts-ignore canGoBack is on the underlying navigator
      if (router.canGoBack?.()) router.back();
      else router.replace('/(tabs)/profile');
    } catch {
      router.back();
    }
  };

  return (
    <View style={[s.wrap, { paddingTop: Math.max(insets.top, Platform.OS === 'android' ? 12 : 8) }]}>
      <View style={s.row}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          onPress={goBack}
          style={s.backBtn}
          testID="screen-back"
        >
          <Ionicons name="chevron-back" size={24} color={C.text} />
        </TouchableOpacity>

        <View style={s.titleCol}>
          <Text style={s.title} numberOfLines={1}>{title}</Text>
          {subtitle ? <Text style={s.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
        </View>

        {rightAction ? (
          <TouchableOpacity
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            onPress={rightAction.onPress}
            style={s.rightBtn}
            testID={rightAction.testID || 'screen-right'}
          >
            <Ionicons name={rightAction.icon} size={22} color={C.text} />
          </TouchableOpacity>
        ) : (
          // Spacer so the title stays centered
          <View style={s.rightBtn} />
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    backgroundColor: C.bg,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 8,
    minHeight: 52,
  },
  backBtn: {
    width: 44, height: 44,
    alignItems: 'center', justifyContent: 'center',
    borderRadius: 12,
  },
  rightBtn: {
    width: 44, height: 44,
    alignItems: 'center', justifyContent: 'center',
  },
  titleCol: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  title: {
    color: C.text,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  subtitle: {
    color: C.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
});
