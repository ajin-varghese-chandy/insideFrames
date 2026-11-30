import React from 'react';
import { getObjectTypeStyle } from '../../utils/colors';

const CAPITALIZE = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Other');

/**
 * Renders bounding box overlays on top of a video element.
 *
 * Supports both pixel coordinates (using `det.frameSize` or inferred from
 * `videoResolution`) and normalized 0-1 coordinates.
 *
 * Props:
 *   detections       - active detection objects for the current timestamp
 *   renderRect       - { left, top, width, height } of the actual rendered video area
 *   videoResolution  - { width, height } of the source video (fallback for older detections)
 *   maxExtractWidth  - worker FRAME_EXTRACT_MAX_WIDTH default (1280)
 */
export default function BoundingBoxOverlay({
  detections = [],
  renderRect,
  videoResolution,
  maxExtractWidth = 1280,
}) {
  if (!renderRect || !renderRect.width || !renderRect.height || detections.length === 0) {
    return null;
  }

  // Infer source coordinate space width/height when `det.frameSize` is absent
  const inferFrameDims = (det, bbox) => {
    if (det.frameSize?.width && det.frameSize?.height) {
      return { fw: det.frameSize.width, fh: det.frameSize.height };
    }
    const maxCoord = Math.max(
      bbox.x + (bbox.width ?? bbox.w ?? 0),
      bbox.y + (bbox.height ?? bbox.h ?? 0)
    );
    if (maxCoord <= 1.05) {
      return { fw: 1, fh: 1 };
    }
    const vw = videoResolution?.width;
    const vh = videoResolution?.height;
    if (vw && vh) {
      if (vw > maxExtractWidth) {
        const scale = maxExtractWidth / vw;
        return { fw: maxExtractWidth, fh: Math.round((vh * scale) / 2) * 2 };
      }
      return { fw: vw, fh: vh };
    }
    return { fw: renderRect.width, fh: renderRect.height };
  };

  return (
    <svg
      className="pointer-events-none absolute"
      style={{
        left: renderRect.left,
        top: renderRect.top,
        width: renderRect.width,
        height: renderRect.height,
      }}
      viewBox={`0 0 ${renderRect.width} ${renderRect.height}`}
      aria-hidden="true"
    >
      {detections.map((det, idx) => {
        const bbox = det.boundingBox ?? det.bbox ?? det.bounding_box;
        if (!bbox) return null;

        const rawW = bbox.width ?? bbox.w ?? 0;
        const rawH = bbox.height ?? bbox.h ?? 0;
        if (rawW <= 0 || rawH <= 0) return null;

        const { fw, fh } = inferFrameDims(det, bbox);
        const scaleX = renderRect.width / fw;
        const scaleY = renderRect.height / fh;

        const x = bbox.x * scaleX;
        const y = bbox.y * scaleY;
        const w = rawW * scaleX;
        const h = rawH * scaleY;

        const rawType = det.objectType ?? det.object_type ?? det.type ?? 'other';
        const style = getObjectTypeStyle(CAPITALIZE(rawType));
        const stroke = style.hex ?? '#3b82f6';

        const personName = det.face?.personName;
        const trackPart = det.trackId ? `#${det.trackId}` : '';
        const confPart = det.confidence != null ? ` ${Math.round(det.confidence * 100)}%` : '';
        const labelText = personName
          ? `${personName}${confPart}`
          : `${CAPITALIZE(rawType)}${trackPart ? ` ${trackPart}` : ''}${confPart}`;

        const labelW = Math.max(labelText.length * 6.5 + 12, 54);
        const labelY = y >= 20 ? y - 19 : y + 2;

        return (
          <g key={det._id ?? det.id ?? `${det.trackId ?? 'det'}-${det.frameNumber ?? idx}`}>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              fill="none"
              stroke={personName ? '#16a34a' : stroke}
              strokeWidth="2"
              rx="3"
            />
            <rect
              x={x}
              y={labelY}
              width={labelW}
              height={18}
              fill={personName ? '#16a34a' : stroke}
              fillOpacity="0.9"
              rx="3"
            />
            <text
              x={x + 6}
              y={labelY + 13}
              fill="#ffffff"
              fontSize="11"
              fontWeight="600"
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              {labelText}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
