'use client';
import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import { fields, type Property } from '@/lib/model';
export default function MapView({
  properties,
  onOpen,
}: {
  properties: Property[];
  onOpen: (id: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const coords = useMemo(
    () =>
      properties.filter((p) => {
        const f = fields(p);
        return f.lat != null && f.lng != null;
      }),
    [properties],
  );
  useEffect(() => {
    if (!host.current || !coords.length) return;
    const map = L.map(host.current);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
    const points: L.LatLngTuple[] = [];
    for (const p of coords) {
      const f = fields(p);
      const position: L.LatLngTuple = [f.lat!, f.lng!];
      points.push(position);
      const label =
        f.title + (f.approximate ? ' · coordenadas aproximadas' : '');
      const node = document.createElement('button');
      node.type = 'button';
      node.textContent = label;
      node.className = 'text-link';
      node.addEventListener('click', () => onOpen(p.id));
      const icon = L.divIcon({
        className: 'map-pin',
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      L.marker(position, { icon, title: label, alt: label })
        .addTo(map)
        .bindPopup(node);
    }
    map.fitBounds(points, { padding: [45, 45], maxZoom: 14 });
    return () => {
      map.remove();
    };
  }, [coords, onOpen]);
  if (!coords.length)
    return (
      <div className="panel empty">
        Nenhum imóvel filtrado tem coordenadas registadas.
      </div>
    );
  return (
    <section className="panel section">
      <p className="muted">
        {coords.length} imóveis no mapa. As coordenadas aproximadas estão
        assinaladas.
      </p>
      <div className="map" ref={host} aria-label="Mapa dos imóveis" />
    </section>
  );
}
