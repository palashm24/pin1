import React from 'react';
import { Platform } from 'react-native';
import MapView, { Marker, Circle, PROVIDER_GOOGLE } from 'react-native-maps';
import { C } from './theme';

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
            radius={50}
            strokeColor={C.primary}
            fillColor="rgba(22,163,74,0.18)"
            strokeWidth={2}
          />
        </>
      )}
    </MapView>
  );
}
