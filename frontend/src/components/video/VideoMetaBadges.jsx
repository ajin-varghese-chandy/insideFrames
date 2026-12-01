import React from 'react';
import { Clock, HardDrive, Monitor, MapPin, Camera, Calendar } from 'lucide-react';
import { formatDuration, formatBytes, formatDate } from '../../utils/formatters';

function formatResolution(video) {
  const w = video?.resolution?.width  ?? video?.width;
  const h = video?.resolution?.height ?? video?.height;
  if (!w || !h) return null;
  return `${w} × ${h}`;
}

export default function VideoMetaBadges({ video }) {
  const items = [
    { icon: Clock,     label: 'Duration',   value: formatDuration(video?.duration) },
    { icon: HardDrive, label: 'Size',       value: formatBytes(video?.size) },
    { icon: Monitor,   label: 'Resolution', value: formatResolution(video) },
    { icon: MapPin,    label: 'Location',   value: video?.location },
    { icon: Camera,    label: 'Source',     value: video?.cameraName },
    { icon: Calendar,  label: 'Recorded',   value: formatDate(video?.recordingDate) },
  ];

  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
      {items.map((item) =>
        item.value ? (
          <div key={item.label}>
            <dt className="text-xs text-gray-400 flex items-center gap-1.5 mb-0.5">
              <item.icon size={12} />
              {item.label}
            </dt>
            <dd className="text-sm font-medium text-gray-800">{item.value}</dd>
          </div>
        ) : null
      )}
    </dl>
  );
}
