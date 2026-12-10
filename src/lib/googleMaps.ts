import { importLibrary, setOptions } from '@googlemaps/js-api-loader';

let googleMapsPromise: Promise<void> | null = null;

export function loadGoogleMaps(): Promise<void> {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
  if (!key) {
    return Promise.reject(new Error('Add VITE_GOOGLE_MAPS_API_KEY to your .env.example file to load Google Maps.'));
  }

  if (!googleMapsPromise) {
    setOptions({ key, v: 'weekly' });
    googleMapsPromise = importLibrary('maps').then(() => undefined);
  }

  return googleMapsPromise;
}

export async function loadGoogleMapsPlaces() {
  await loadGoogleMaps();
  return importLibrary('places');
}
