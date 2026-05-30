import React from 'react';
import MapView, { Marker, Circle, PROVIDER_GOOGLE } from 'react-native-maps';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C } from './theme';

export type Bounty = { id: string; lat: number; lng: number; media_type: string; reward: number; note: string };

export type LiveLensMapProps = {
  region: any;
  pin: { lat: number; lng: number } | null;
  bounties?: Bounty[];
  onRegionChange: (r: any) => void;
  onPress: (lat: number, lng: number) => void;
  onBountyPress?: (b: Bounty) => void;
  showsUser: boolean;
  style?: any;
};

const BOUNTY_COLOR = '#F59E0B';

export default function LiveLensMap({ region, pin, bounties = [], onRegionChange, onPress, onBountyPress, showsUser, style }: LiveLensMapProps) {
  return (
    <MapView
      style={style}
      provider={PROVIDER_GOOGLE}
      region={region}
      onRegionChangeComplete={onRegionChange}
      onPress={(e: any) => onPress(e.nativeEvent.coordinate.latitude, e.nativeEvent.coordinate.longitude)}
      showsUserLocation={showsUser}
      testID="livelens-map"
    >
      {pin && (
        <>
          <Marker coordinate={{ latitude: pin.lat, longitude: pin.lng }} pinColor={C.primary} testID="map-pin-marker" />
          <Circle
            center={{ latitude: pin.lat, longitude: pin.lng }}
            radius={100}
            strokeColor={C.primary}
            fillColor="rgba(22,163,74,0.12)"
            strokeWidth={2}
          />
        </>
      )}
      {bounties.map(b => (
        <React.Fragment key={b.id}>
          {/* Soft 100m glow ring to convey the bounty trigger radius */}
          <Circle
            center={{ latitude: b.lat, longitude: b.lng }}
            radius={100}
            strokeColor={BOUNTY_COLOR}
            fillColor="rgba(245,158,11,0.10)"
            strokeWidth={1.5}
          />
          <Marker
            coordinate={{ latitude: b.lat, longitude: b.lng }}
            title={`🚩 ${b.media_type.toUpperCase()} · +${b.reward} cr`}
            description={b.note?.slice(0, 80) || 'Tap to view bounty'}
            testID={`bounty-marker-${b.id}`}
            onPress={() => onBountyPress?.(b)}
            anchor={{ x: 0.5, y: 0.5 }}
          >
            <View style={styles.bountyMarker}>
              <View style={styles.bountyInner}>
                <Ionicons name="flag" size={14} color="#FFFFFF" />
              </View>
              <View style={styles.bountyBadge}>
                <Text style={styles.bountyBadgeText}>+{b.reward}</Text>
              </View>
            </View>
          </Marker>
        </React.Fragment>
      ))}
    </MapView>
  );
}

const styles = StyleSheet.create({
  bountyMarker: { alignItems: 'center' },
  bountyInner: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: BOUNTY_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  bountyBadge: {
    marginTop: 2,
    backgroundColor: '#111827',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  bountyBadgeText: { color: '#FBBF24', fontSize: 9, fontWeight: '900', letterSpacing: 0.3 },
});
