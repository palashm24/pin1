import React from 'react';
import MapView, { Marker, Circle } from 'react-native-maps';
import { C } from './theme';

const DARK_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#0a0a0a' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#A0A0A0' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0a0a0a' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1a1a1a' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#000814' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
];

export type LiveLensMapProps = {
  region: any;
  pin: { lat: number; lng: number } | null;
  onRegionChange: (r: any) => void;
  onPress: (lat: number, lng: number) => void;
  showsUser: boolean;
  style?: any;
};

export default function LiveLensMap({ region, pin, onRegionChange, onPress, showsUser, style }: LiveLensMapProps) {
  return (
    <MapView
      style={style}
      region={region}
      onRegionChangeComplete={onRegionChange}
      onPress={(e: any) => onPress(e.nativeEvent.coordinate.latitude, e.nativeEvent.coordinate.longitude)}
      showsUserLocation={showsUser}
      customMapStyle={DARK_STYLE}
      testID="livelens-map"
    >
      {pin && (
        <>
          <Marker coordinate={{ latitude: pin.lat, longitude: pin.lng }} pinColor={C.primary} testID="map-pin-marker" />
          <Circle
            center={{ latitude: pin.lat, longitude: pin.lng }}
            radius={50}
            strokeColor={C.primary}
            fillColor="rgba(204,255,0,0.15)"
            strokeWidth={2}
          />
        </>
      )}
    </MapView>
  );
}
