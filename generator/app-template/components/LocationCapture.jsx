import * as Location from 'expo-location';
import LocationCaptureView from './LocationCaptureView';

/** Location Capture on Android / iOS: asks for "while in use" permission, then reads the position (expo-location). */
async function getPosition(accuracy) {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') throw new Error('Location permission was not given.');
  const result = await Location.getCurrentPositionAsync({
    accuracy: accuracy === 'high' ? Location.Accuracy.High : Location.Accuracy.Balanced,
  });
  return {
    latitude: result.coords.latitude,
    longitude: result.coords.longitude,
    accuracy: result.coords.accuracy,
  };
}

export default function LocationCapture(props) {
  return <LocationCaptureView {...props} getPosition={getPosition} />;
}
