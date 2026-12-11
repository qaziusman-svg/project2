export interface CurrentPosition {
  lat: number;
  lng: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
}

export function locationErrorMessage(error: GeolocationPositionError): string {
  if (error.code === GeolocationPositionError.PERMISSION_DENIED) {
    return 'Location permission was denied. Allow location access in your browser and retry.';
  }
  if (error.code === GeolocationPositionError.TIMEOUT) {
    return 'Location is taking too long to respond. Check that GPS is enabled and retry.';
  }
  return 'Location is unavailable. Check that GPS is enabled and retry.';
}

export function requestCurrentPosition(): Promise<CurrentPosition> {
  if (!navigator.geolocation) {
    return Promise.reject(new Error('This browser does not support location.'));
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({
        lat: coords.latitude,
        lng: coords.longitude,
        accuracy: coords.accuracy,
        speed: coords.speed,
        heading: coords.heading,
      }),
      (error) => reject(new Error(locationErrorMessage(error))),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  });
}
