import React from 'react';
import { getObjectTypeStyle } from '../../utils/colors';

/**
 * Renders bounding box overlays on top of a video element.
 *
 * Props:
 *   detections  - array of detection objects with bbox: { x, y, w, h } (normalized 0–1)
 *   videoWidth  - rendered width of the video element in pixels
 *   videoHeight - rendered height of the video element in pixels
 */
export default function BoundingBoxOverlay({ detections = [], videoWidth, videoHeight }) {
  if (!videoWidth || !videoHeight || detections.length === 0) return null;

  return (
    <svg
      className="absolute inset-0 pointer-events-none"
      width={videoWidth}
      height={videoHeight}
      viewBox={`0 0 ${videoWidth} ${videoHeight}`}
    >
      {detections.map((det) => {
        const bbox = det.bbox ?? det.bounding_box;
        if (!bbox) return null;

        const type = det.object_type ?? det.type ?? 'Unknown';
        const style = getObjectTypeStyle(type);

        // bbox values are normalized (0–1)
        const x = bbox.x * videoWidth;
        const y = bbox.y * videoHeight;
        const w = bbox.w * videoWidth;
        const h = bbox.h * videoHeight;

        const colorClass = style.text.replace('text-', '');
        // Map tailwind color intent to SVG stroke colors
        const strokeMap = {
          'blue-700': '#1d4ed8',
          'green-700': '#15803d',
          'orange-700': '#c2410c',
          'red-700': '#b91c1c',
          'purple-700': '#7e22ce',
          'yellow-700': '#a16207',
          'gray-700': '#374151',
        };
        const stroke = strokeMap[colorClass] ?? '#6366f1';

        return (
          <g key={det.id ?? `${det.track_id}-${det.timestamp}`}>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              fill="none"
              stroke={stroke}
              strokeWidth="2"
              strokeDasharray="0"
              rx="2"
            />
            {/* Label */}
            <rect
              x={x}
              y={y - 18}
              width={Math.max(type.length * 7 + 12, 50)}
              height={18}
              fill={stroke}
              rx="2"
            />
            <text
              x={x + 6}
              y={y - 5}
              fill="white"
              fontSize="11"
              fontWeight="600"
              fontFamily="system-ui, sans-serif"
            >
              {type}
              {det.confidence ? ` ${(det.confidence * 100).toFixed(0)}%` : ''}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
