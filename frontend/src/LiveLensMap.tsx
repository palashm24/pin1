import React from 'react';
import MapView, { Marker, Circle, PROVIDER_GOOGLE } from 'react-native-maps';
import { View, Text, StyleSheet } from 'react-native';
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

const BOUNTY_COLOR = '#F59E0B';
const SPOT_COLOR = '#16A34A';
const SPOT_HOT_COLOR = '#DC2626';

export default function LiveLensMap({ region, pin, bounties = [], spots = [], onRegionChange, onPress, onBountyPress, onSpotPress, showsUser, style }: LiveLensMapProps) {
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

      {/* Bounty pins */}
      {bounties.map(b => (
        <React.Fragment key={`b-${b.id}`}>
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

      {/* Spot Feed pins — glow if hot (any media <1h old) */}
      {spots.map(c => (
        <React.Fragment key={`s-${c.latest_id}`}>
          {c.hot && (
            <Circle
              center={{ latitude: c.anchor_lat, longitude: c.anchor_lng }}
              radius={80}
              strokeColor={SPOT_HOT_COLOR}
              fillColor="rgba(220,38,38,0.10)"
              strokeWidth={2}
            />
          )}
          <Marker
            coordinate={{ latitude: c.anchor_lat, longitude: c.anchor_lng }}
            title={c.hot ? '🔴 LIVE now' : 'Spot Feed'}
            description={`${c.count} post${c.count > 1 ? 's' : ''} in the last 24h`}
            testID={`spot-marker-${c.latest_id}`}
            onPress={() => onSpotPress?.(c)}
            anchor={{ x: 0.5, y: 0.5 }}
          >
            <View style={styles.spotMarker}>
              <View style={[styles.spotInner, c.hot && styles.spotInnerHot]}>
                <Ionicons name={c.latest_media_type === 'video' ? 'videocam' : 'camera'} size={14} color="#FFFFFF" />
              </View>
              {c.count > 1 && (
                <View style={styles.spotBadge}>
                  <Text style={styles.spotBadgeText}>{c.count > 9 ? '9+' : c.count}</Text>
                </View>
              )}
              {c.hot && (
                <View style={styles.liveDotMarker} />
              )}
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
    width: 32, height: 32, borderRadius: 16, backgroundColor: BOUNTY_COLOR,
    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  bountyBadge: { marginTop: 2, backgroundColor: '#111827', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 },
  bountyBadgeText: { color: '#FBBF24', fontSize: 9, fontWeight: '900', letterSpacing: 0.3 },

  spotMarker: { alignItems: 'center', justifyContent: 'center' },
  spotInner: {
    width: 30, height: 30, borderRadius: 15, backgroundColor: SPOT_COLOR,
    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 5,
  },
  spotInnerHot: {
    backgroundColor: SPOT_HOT_COLOR,
    shadowColor: SPOT_HOT_COLOR,
    shadowOpacity: 0.6,
    shadowRadius: 10,
  },
  spotBadge: {
    position: 'absolute', top: -6, right: -6,
    backgroundColor: '#0F172A',
    minWidth: 18, height: 18, borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: '#FFFFFF',
  },
  spotBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900' },
  liveDotMarker: {
    position: 'absolute', bottom: -6, left: -6,
    width: 12, height: 12, borderRadius: 6,
    backgroundColor: SPOT_HOT_COLOR, borderWidth: 2, borderColor: '#FFFFFF',
  },
});
