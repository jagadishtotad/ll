import { MapContainer, TileLayer, Marker, Circle, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

const center = [40.7128, -74.0060];

const getLatLng = (x, y) => {
  const latOffset = (50 - y) * 0.01;
  const lngOffset = (x - 50) * 0.02;
  return [center[0] + latOffset, center[1] + lngOffset];
};

const createServiceIcon = (agent) => {
  const statusColor = agent.status === 'stable' ? '#22c55e' : agent.status === 'stressed' ? '#f59e0b' : '#ef4444';
  const badge = agent.armyBoost > 0 ? '<span style="position:absolute;right:-4px;top:-4px;width:14px;height:14px;border-radius:50%;background:#f97316;color:#fff;font-size:10px;display:flex;align-items:center;justify-content:center;">★</span>' : '';
  return L.divIcon({
    className: 'custom-service-icon',
    html: `
      <div style="position:relative;display:flex;align-items:center;justify-content:center;width:46px;height:46px;border:2px solid ${statusColor};border-radius:50%;background:rgba(15,23,42,0.95);box-shadow:0 0 14px ${statusColor}44;">
        <span style="font-size:18px;line-height:1;">${agent.icon}</span>
        ${badge}
      </div>
    `,
    iconSize: [46, 46],
    iconAnchor: [23, 23],
    popupAnchor: [0, -28],
  });
};

const MapView = ({ scenario, agents }) => {
  const affectedAreas = {
    normal: [
      { center, radius: 2600, color: '#22c55e', fillColor: '#22c55e', fillOpacity: 0.16 }
    ],
    earthquake: [
      { center, radius: 2100, color: '#ef4444', fillColor: '#ef4444', fillOpacity: 0.24 }
    ],
    flood: [
      { center: [40.6928, -74.0060], radius: 1800, color: '#ef4444', fillColor: '#ef4444', fillOpacity: 0.24 }
    ],
    gridFailure: [
      { center, radius: 3000, color: '#ef4444', fillColor: '#ef4444', fillOpacity: 0.18 }
    ]
  };

  return (
    <MapContainer center={center} zoom={12} style={{ height: '430px', width: '100%', borderRadius: '12px', overflow: 'hidden' }}>
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      />
      {affectedAreas[scenario]?.map((area, index) => (
        <Circle
          key={index}
          center={area.center}
          radius={area.radius}
          pathOptions={{ color: area.color, fillColor: area.fillColor, fillOpacity: area.fillOpacity, weight: 2 }}
        />
      ))}
      {agents.map(agent => (
        <Marker key={agent.id} position={getLatLng(agent.x, agent.y)} icon={createServiceIcon(agent)}>
          <Tooltip direction="bottom" offset={[0, 10]} opacity={0.95} permanent>
            <div style={{ fontSize: 10, letterSpacing: '0.1em', color: '#cbd5e1', textAlign: 'center' }}>{agent.name.toUpperCase()}</div>
          </Tooltip>
        </Marker>
      ))}
    </MapContainer>
  );
};

export default MapView;