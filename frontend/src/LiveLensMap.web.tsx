import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C } from './theme';

export type LiveLensMapProps = {
  region: any;
  pin: { lat: number; lng: number } | null;
  onRegionChange: (r: any) => void;
  onPress: (lat: number, lng: number) => void;
  showsUser: boolean;
  style?: any;
};

export default function LiveLensMap({ pin, onPress, style }: LiveLensMapProps) {
  return (
    <View style={[style, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F7FA' }]} testID="livelens-map-fallback">
      <Ionicons name="locate" size={48} color={C.primary} />
      <Text style={{ color: C.text, marginTop: 12, fontWeight: '800', letterSpacing: 1 }}>RADAR · NATIVE ONLY</Text>
      <Text style={{ color: C.textMuted, marginTop: 6, fontSize: 12 }}>Open in Expo Go on a phone for live map</Text>
      <TouchableOpacity
        testID="set-default-pin-button"
        style={{ marginTop: 20, padding: 12, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border }}
        onPress={() => onPress(19.076, 72.8777)}
      >
        <Text style={{ color: C.primary, fontWeight: '800' }}>SET DEMO PIN (MUMBAI)</Text>
      </TouchableOpacity>
      {pin && <Text style={{ color: C.textMuted, marginTop: 12, fontSize: 11 }}>Pin: {pin.lat.toFixed(4)}, {pin.lng.toFixed(4)}</Text>}
    </View>
  );
}
