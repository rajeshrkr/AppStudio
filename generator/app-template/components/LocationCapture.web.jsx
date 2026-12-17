import LocationCaptureView from './LocationCaptureView';

/** Location Capture in the browser (web export, Studio preview): the browser's geolocation (HTTPS or localhost). */
function getPosition(accuracy) {
  return new Promise((resolve, reject) => {
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : null;
    if (!geo) {
      reject(new Error('This browser cannot read the location.'));
      return;
    }
    geo.getCurrentPosition(
      (p) =>
        resolve({
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracy: p.coords.accuracy,
        }),
      (e) => reject(new Error(e && e.code === 1 ? 'Location permission was not given.' : 'Could not read the location.')),
      {
        enableHighAccuracy: accuracy === 'high',
        timeout: 15000,
        maximumAge: 0,
      },
    );
  });
}

export default function LocationCapture(props) {
  return <LocationCaptureView {...props} getPosition={getPosition} />;
}
