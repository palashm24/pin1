import React from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C } from './theme';
import { SpotCluster } from './spot';

export type Bounty = { id: string; lat: number; lng: number; media_type: string; reward: number; note: string };
export type LiveLensMapProps = {
  region: any;
  pin: { lat: number; lng: number } | null;
  bounties?: Bounty[];
  spots?: SpotCluster[];
  onRegionChange: (r: any) => void;
  onPress: (lat: number, lng: number) => void;
  onBountyPress?: (b: Bounty) => void;
  onSpotPress?: (c: SpotCluster) => void;
  showsUser: boolean;
  style?: any;
};

export default function LiveLensMap({ pin, bounties = [], spots = [], style }: LiveLensMapProps) {
  const hot = spots.filter(s => s.hot).length;
  return (
    <View style={[style, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F7FA' }]} testID="livelens-map-fallback">
      <Ionicons name="locate" size={48} color={C.primary} />
      <Text style={{ color: C.text, marginTop: 12, fontWeight: '800', letterSpacing: 1 }}>RADAR · NATIVE ONLY</Text>
      <Text style={{ color: C.textMuted, marginTop: 6, fontSize: 12 }}>Open in Expo Go on a phone for live map</Text>
      {bounties.length > 0 && (
        <Text style={{ color: '#F59E0B', marginTop: 12, fontSize: 12, fontWeight: '800' }}>🚩 {bounties.length} active bounty pin(s) nearby</Text>
      )}
      {spots.length > 0 && (
        <Text style={{ color: hot > 0 ? '#DC2626' : C.primary, marginTop: 6, fontSize: 12, fontWeight: '800' }}>
          📷 {spots.length} spot{spots.length > 1 ? 's' : ''} · {hot} LIVE now
        </Text>
      )}
      {pin && <Text style={{ color: C.textMuted, marginTop: 12, fontSize: 11 }}>Pin: {pin.lat.toFixed(4)}, {pin.lng.toFixed(4)}</Text>}
    </View>
  );
}
