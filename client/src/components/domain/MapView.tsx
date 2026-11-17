import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import 'leaflet/dist/leaflet.css';

export interface MapMarker {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  level?: 'low' | 'moderate' | 'high' | 'unknown';
  subtitle?: string;
  detail?: string;
  riskLabel?: string;
}

const LEVEL_COLORS: Record<NonNullable<MapMarker['level']>, string> = {
  low: 'hsl(var(--risk-low))',
  moderate: 'hsl(var(--risk-moderate))',
  high: 'hsl(var(--risk-high))',
  unknown: 'hsl(var(--risk-unknown))',
};

function markerIcon(level: NonNullable<MapMarker['level']>) {
  const color = LEVEL_COLORS[level];
  return L.divIcon({
    className: 'farm-leaflet-marker',
    html: `<div class="risk-marker" style="background:${color}" aria-hidden="true"><span><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg></span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    popupAnchor: [0, -28],
  });
}

function createClusterIcon(cluster: L.MarkerCluster) {
  return L.divIcon({
    html: `<div class="cluster-marker-inner">${cluster.getChildCount()}</div>`,
    className: 'leaflet-marker-icon cluster-marker',
    iconSize: L.point(42, 42, true),
  });
}

function FitBounds({
  markers,
  focusedId,
}: {
  markers: MapMarker[];
  focusedId?: string | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (focusedId) {
      const marker = markers.find((item) => item.id === focusedId);
      if (marker) {
        map.flyTo([marker.latitude, marker.longitude], Math.max(map.getZoom(), 13), {
          duration: 0.6,
        });
      }
      return;
    }
    if (markers.length === 0) return;
    if (markers.length === 1) {
      map.setView([markers[0].latitude, markers[0].longitude], 11);
      return;
    }
    const bounds = L.latLngBounds(markers.map((item) => [item.latitude, item.longitude] as [number, number]));
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 13 });
  }, [markers, focusedId, map]);

  return null;
}

function Recenter({ latitude, longitude, zoom = 10 }: { latitude: number; longitude: number; zoom?: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([latitude, longitude], zoom);
  }, [latitude, longitude, zoom, map]);
  return null;
}

function ClickHandler({ onPick }: { onPick?: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(event) {
      onPick?.(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

export interface MapViewProps {
  markers: MapMarker[];
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  onPick?: (lat: number, lng: number) => void;
  onSelect?: (id: string) => void;
  focusedId?: string | null;
  recenter?: [number, number] | null;
  draggableId?: string | null;
  onDragEnd?: (id: string, lat: number, lng: number) => void;
  autoFit?: boolean;
  ariaLabel: string;
}

export default function MapView({
  markers,
  center = [23.8103, 90.4125],
  zoom = 7,
  heightClass = 'h-[380px]',
  onPick,
  onSelect,
  focusedId,
  recenter,
  draggableId,
  onDragEnd,
  autoFit = true,
  ariaLabel,
}: MapViewProps) {
  const stableMarkers = useMemo(() => markers, [markers]);

  return (
    <div className={`relative isolate overflow-hidden rounded-xl border border-border ${heightClass}`} role="application" aria-label={ariaLabel}>
      <MapContainer
        center={center}
        zoom={zoom}
        scrollWheelZoom={false}
        className="h-full w-full"
        attributionControl
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
          maxZoom={19}
        />
        <ClickHandler onPick={onPick} />
        {autoFit ? <FitBounds markers={stableMarkers} focusedId={focusedId} /> : null}
        {recenter ? <Recenter latitude={recenter[0]} longitude={recenter[1]} /> : null}
        {stableMarkers.length > 1 ? (
          <MarkerClusterGroup chunkedLoading iconCreateFunction={createClusterIcon} showCoverageOnHover={false}>
            {stableMarkers.map((marker) => (
              <Marker
                key={marker.id}
                position={[marker.latitude, marker.longitude]}
                icon={markerIcon(marker.level ?? 'unknown')}
                draggable={draggableId === marker.id}
                eventHandlers={{
                  ...(draggableId === marker.id && onDragEnd
                    ? {
                        dragend: (event) => {
                          const next = (event.target as L.Marker).getLatLng();
                          onDragEnd(marker.id, next.lat, next.lng);
                        },
                      }
                    : {}),
                  ...(onSelect ? { click: () => onSelect(marker.id) } : {}),
                }}
              >
                <Popup>
                  <div className="min-w-[180px] space-y-1">
                    <p className="font-semibold text-foreground">{marker.name}</p>
                    {marker.subtitle ? <p className="text-xs text-muted-foreground">{marker.subtitle}</p> : null}
                    {marker.detail ? <p className="text-xs text-muted-foreground">{marker.detail}</p> : null}
                    {marker.riskLabel ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ background: LEVEL_COLORS[marker.level ?? 'unknown'] }}
                          aria-hidden="true"
                        />
                        {marker.riskLabel}
                      </span>
                    ) : null}
                  </div>
                </Popup>
              </Marker>
            ))}
          </MarkerClusterGroup>
        ) : (
          stableMarkers.map((marker) => (
            <Marker
              key={marker.id}
              position={[marker.latitude, marker.longitude]}
              icon={markerIcon(marker.level ?? 'unknown')}
              draggable={draggableId === marker.id}
              eventHandlers={{
                ...(draggableId === marker.id && onDragEnd
                  ? {
                      dragend: (event) => {
                        const next = (event.target as L.Marker).getLatLng();
                        onDragEnd(marker.id, next.lat, next.lng);
                      },
                    }
                  : {}),
                ...(onSelect ? { click: () => onSelect(marker.id) } : {}),
              }}
            >
              <Popup>
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">{marker.name}</p>
                  {marker.subtitle ? <p className="text-xs text-muted-foreground">{marker.subtitle}</p> : null}
                  {marker.riskLabel ? <p className="text-xs font-semibold">{marker.riskLabel}</p> : null}
                </div>
              </Popup>
            </Marker>
          ))
        )}
      </MapContainer>
    </div>
  );
}
