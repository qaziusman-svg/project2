import { importLibrary } from '@googlemaps/js-api-loader';
import { useEffect, useRef, useState } from 'react';
import type { DriverWithProfile } from '@/lib/types';
import { classNames } from '@/lib/helpers';
import { loadGoogleMaps } from '@/lib/googleMaps';

interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  sublabel?: string;
  accuracy?: number;
  color: string;
  icon?: 'minibus' | 'pickup' | 'dropoff';
}

function createMarkerOverlay(map: google.maps.Map, marker: MapMarker, focused: boolean): google.maps.OverlayView {
  class MarkerOverlay extends google.maps.OverlayView {
    private readonly position: google.maps.LatLng;
    private readonly element: HTMLDivElement;

    constructor() {
      super();
      this.position = new google.maps.LatLng(marker.lat, marker.lng);
      this.element = createMarkerElement(marker, focused);
      this.setMap(map);
    }

    onAdd() {
      this.getPanes()?.overlayMouseTarget.appendChild(this.element);
    }

    draw() {
      const point = this.getProjection().fromLatLngToDivPixel(this.position);
      if (!point) return;
      this.element.style.left = `${point.x}px`;
      this.element.style.top = `${point.y}px`;
    }

    onRemove() {
      this.element.remove();
    }
  }

  return new MarkerOverlay();
}

function createMarkerElement(marker: MapMarker, focused: boolean): HTMLDivElement {
  const element = document.createElement('div');
  element.className = 'live-map-marker';
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', [marker.label, marker.sublabel].filter(Boolean).join(': '));

  const icon = document.createElement('span');
  if (marker.icon === 'minibus') {
    icon.className = 'live-map-bus-icon';
    icon.style.backgroundColor = marker.color;
    icon.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 4h16a4 4 0 0 1 4 4v15H4V8a4 4 0 0 1 4-4ZM4 11h24M9 5v6m14-6v6M4 18h24M8 23v3m16-3v3" /><path d="M9 14h5v3H9zm9 0h5v3h-5z" /></svg>';
  } else if (marker.icon === 'pickup' || marker.icon === 'dropoff') {
    icon.className = 'live-map-stop-icon';
    icon.style.backgroundColor = marker.color;
    const stopLetter = marker.icon === 'pickup' ? 'P' : 'D';
    icon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><text x="12" y="13.5" text-anchor="middle" fill="white" stroke="none" font-family="ui-sans-serif,system-ui,sans-serif" font-size="9" font-weight="700">${stopLetter}</text></svg>`;
  } else {
    icon.className = classNames('live-map-marker-dot', focused && 'live-map-marker-dot-focused');
    icon.style.backgroundColor = marker.color;
  }
  element.appendChild(icon);

  const tooltip = document.createElement('span');
  tooltip.className = 'live-map-tooltip';
  tooltip.textContent = marker.label;
  if (marker.sublabel) {
    const sublabel = document.createElement('small');
    sublabel.textContent = marker.sublabel;
    tooltip.append(document.createElement('br'), sublabel);
  }
  element.appendChild(tooltip);
  return element;
}

export function LiveMap({ markers, focusId, className, followFocus = true }: {
  markers: MapMarker[];
  focusId?: string | null;
  className?: string;
  followFocus?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const overlaysRef = useRef<google.maps.OverlayView[]>([]);
  const circlesRef = useRef<google.maps.Circle[]>([]);
  const routeRef = useRef<google.maps.Polyline | null>(null);
  const hasInitialViewportRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let active = true;
    const resizeObserver = new ResizeObserver(() => {
      if (mapRef.current) google.maps.event.trigger(mapRef.current, 'resize');
    });
    resizeObserver.observe(container);

    void loadGoogleMaps().then(() => {
      if (!active) return;
      const map = new google.maps.Map(container, {
        center: { lat: 0, lng: 0 },
        zoom: 2,
        zoomControl: true,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        clickableIcons: false,
      });
      mapRef.current = map;
      setMapReady(true);
    }).catch((loadError: unknown) => {
      if (!active) return;
      setError(loadError instanceof Error ? loadError.message : 'Google Maps could not be loaded.');
    });

    return () => {
      active = false;
      resizeObserver.disconnect();
      overlaysRef.current.forEach((overlay) => overlay.setMap(null));
      circlesRef.current.forEach((circle) => circle.setMap(null));
      routeRef.current?.setMap(null);
      overlaysRef.current = [];
      circlesRef.current = [];
      routeRef.current = null;
      if (mapRef.current) google.maps.event.clearInstanceListeners(mapRef.current);
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    overlaysRef.current.forEach((overlay) => overlay.setMap(null));
    circlesRef.current.forEach((circle) => circle.setMap(null));
    overlaysRef.current = [];
    circlesRef.current = [];

    const validMarkers = markers.filter(({ lat, lng }) =>
      Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    );
    for (const marker of validMarkers) {
      if (marker.accuracy != null && Number.isFinite(marker.accuracy) && marker.accuracy > 0) {
        circlesRef.current.push(new google.maps.Circle({
          map,
          center: { lat: marker.lat, lng: marker.lng },
          radius: marker.accuracy,
          strokeColor: marker.color,
          strokeWeight: 1,
          fillColor: marker.color,
          fillOpacity: 0.12,
        }));
      }

      overlaysRef.current.push(createMarkerOverlay(map, marker, marker.id === focusId));
    }

    if (validMarkers.length === 0 || (!followFocus && hasInitialViewportRef.current)) return;

    const bounds = new google.maps.LatLngBounds();
    validMarkers.forEach(({ lat, lng }) => bounds.extend({ lat, lng }));
    const northEast = bounds.getNorthEast();
    const southWest = bounds.getSouthWest();
    if (
      validMarkers.length === 1 ||
      (northEast.lat() === southWest.lat() && northEast.lng() === southWest.lng())
    ) {
      map.setCenter(bounds.getCenter());
      map.setZoom(14);
    } else {
      const focusedMarker = followFocus ? validMarkers.find(({ id }) => id === focusId) : undefined;
      if (focusedMarker) {
        map.panTo({ lat: focusedMarker.lat, lng: focusedMarker.lng });
        map.setZoom(Math.max(map.getZoom() ?? 2, 14));
      } else {
        map.fitBounds(bounds, 40);
      }
    }
    if (!followFocus) hasInitialViewportRef.current = true;
  }, [markers, focusId, followFocus, mapReady]);

  const pickup = markers.find(({ id }) => id === 'pickup');
  const dropoff = markers.find(({ id }) => id === 'dropoff');
  const pickupLat = pickup?.lat;
  const pickupLng = pickup?.lng;
  const dropoffLat = dropoff?.lat;
  const dropoffLng = dropoff?.lng;

  useEffect(() => {
    const map = mapRef.current;
    routeRef.current?.setMap(null);
    routeRef.current = null;
    setRouteError(null);
    if (!map || !mapReady || pickupLat == null || pickupLng == null || dropoffLat == null || dropoffLng == null) return;

    let active = true;
    void loadGoogleMaps().then(async () => {
      const { Route } = await importLibrary('routes');
      const { routes } = await Route.computeRoutes({
        origin: { lat: pickupLat, lng: pickupLng },
        destination: { lat: dropoffLat, lng: dropoffLng },
        travelMode: 'DRIVING',
        fields: ['path'],
      });
      if (!active) return;
      const path = routes?.[0]?.path;
      if (!path?.length) throw new Error('Google Maps did not return a driving route for these locations.');
      routeRef.current = new google.maps.Polyline({
        map,
        path,
        strokeColor: '#0284c7',
        strokeOpacity: 0.9,
        strokeWeight: 5,
        zIndex: 1,
      });
    }).catch((routeLoadError: unknown) => {
      if (active) setRouteError(routeLoadError instanceof Error ? routeLoadError.message : 'The route could not be loaded.');
    });

    return () => {
      active = false;
      routeRef.current?.setMap(null);
      routeRef.current = null;
    };
  }, [pickupLat, pickupLng, dropoffLat, dropoffLng, mapReady]);

  return (
    <div className={classNames('relative overflow-hidden rounded-2xl bg-slate-50', className)}>
      <div ref={containerRef} className="absolute inset-0" />
      {error && (
        <div role="alert" className="absolute inset-0 z-10 flex items-center justify-center bg-slate-50 p-4 text-center text-sm text-rose-700">
          {error}
        </div>
      )}
      {routeError && !error && (
        <div role="alert" className="absolute bottom-3 left-3 right-3 z-10 rounded-lg bg-white/95 px-3 py-2 text-xs text-rose-700 shadow">
          Route unavailable: {routeError}
        </div>
      )}
      {!mapReady && !error && (
        <div role="status" className="absolute inset-0 z-10 flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading Google Maps…
        </div>
      )}
    </div>
  );
}

export function markerFromDriver(d: DriverWithProfile, accuracy?: number): MapMarker {
  const colorMap: Record<string, string> = { online: '#10b981', on_trip: '#0ea5e9', offline: '#cbd5e1' };
  return {
    id: d.id,
    lat: d.last_lat ?? 0,
    lng: d.last_lng ?? 0,
    label: d.profile.name,
    sublabel: accuracy == null ? d.plate_number : `${d.plate_number} · ±${Math.round(accuracy)} m`,
    accuracy,
    color: colorMap[d.availability] ?? '#64748b',
  };
}
