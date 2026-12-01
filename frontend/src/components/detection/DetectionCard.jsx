import React, { useState } from 'react';
import { Clock, Target, ChevronDown, ChevronUp, User, ScanFace } from 'lucide-react';
import Badge from '../common/Badge';
import { formatTimestamp, formatConfidence } from '../../utils/formatters';
import { detectionThumbnailUrl } from '../../utils/thumbnails';
import { getObjectTypeStyle, getColorBg } from '../../utils/colors';
import { isPersonType, isVehicleType } from '../../utils/objectClasses';

const HAIR_COLOR_BG = {
  black:  'bg-gray-900',
  brown:  'bg-amber-800',
  blonde: 'bg-yellow-300',
  gray:   'bg-gray-400',
  white:  'bg-gray-100 border border-gray-300',
  red:    'bg-red-600',
  auburn: 'bg-orange-800',
  blue:   'bg-blue-500',
  green:  'bg-green-500',
  pink:   'bg-pink-400',
};

const SKIN_TONE_BG = {
  light:  'bg-amber-100 border border-amber-200',
  medium: 'bg-amber-300',
  olive:  'bg-yellow-600',
  dark:   'bg-amber-800',
};

const PERSON_ATTRS = [
  { key: 'shirtColor', label: 'Shirt',      colorBg: null      },
  { key: 'pantColor',  label: 'Pants',      colorBg: null      },
  { key: 'hairColor',  label: 'Hair color', colorBg: HAIR_COLOR_BG },
  { key: 'hairType',   label: 'Hair type',  colorBg: undefined },
  { key: 'skinColor',  label: 'Skin tone',  colorBg: SKIN_TONE_BG },
];

const VEHICLE_ATTRS = [
  { key: 'vehicleColor', label: 'Color', colorBg: null },
];

function AttrChip({ label, value, colorBg }) {
  if (!value || value === 'unknown') return null;
  const bgClass =
    colorBg === undefined ? null :
    colorBg === null      ? getColorBg(value) :
                            (colorBg[value] ?? 'bg-gray-300');
  return (
    <div className="flex items-center gap-1.5">
      {bgClass && <span className={`w-3 h-3 rounded-full flex-shrink-0 ${bgClass}`} />}
      <span className="text-xs text-gray-500">{label}:</span>
      <span className="text-xs font-medium text-gray-700 capitalize">{value}</span>
    </div>
  );
}

export default function DetectionCard({ detection, onSeek }) {
  const [expanded, setExpanded] = useState(false);
  const [imgError, setImgError] = useState(false);

  const objType   = detection.objectType ?? 'unknown';
  const style     = getObjectTypeStyle(objType);
  const attrs     = detection.attributes ?? {};
  const isPerson  = isPersonType(objType);
  const isVehicle = isVehicleType(objType);

  const hasAttrs = isPerson
    ? PERSON_ATTRS.some(({ key }) => attrs[key] && attrs[key] !== 'unknown')
    : isVehicle
    ? VEHICLE_ATTRS.some(({ key }) => attrs[key] && attrs[key] !== 'unknown')
    : false;

  const thumbnailUrl = detectionThumbnailUrl(detection.thumbnailPath);

  const badgeVariant =
    style?.text?.includes('blue')   ? 'blue'   :
    style?.text?.includes('green')  ? 'green'  :
    style?.text?.includes('orange') ? 'orange' :
    style?.text?.includes('red')    ? 'red'    :
    style?.text?.includes('purple') ? 'purple' :
    style?.text?.includes('yellow') ? 'yellow' :
    'gray';

  const attrList = isPerson ? PERSON_ATTRS : isVehicle ? VEHICLE_ATTRS : [];

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden hover:shadow-md transition-shadow">
      <div className="flex gap-4 p-4">
        {/* Thumbnail */}
        <div className="w-20 h-16 rounded-lg bg-gray-900 overflow-hidden flex-shrink-0">
          {thumbnailUrl && !imgError ? (
            <img
              src={thumbnailUrl}
              alt={`${objType} detection`}
              className="w-full h-full object-cover"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              {isPerson
                ? <User size={20} className="text-gray-600" />
                : <Target size={20} className="text-gray-600" />}
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant={badgeVariant} size="sm">{objType}</Badge>
              {detection.face?.personName && (
                <Badge variant="green" size="sm">
                  <ScanFace size={11} />
                  {detection.face.personName}
                  {detection.face.similarity != null && (
                    <span className="opacity-70">
                      {Math.round(detection.face.similarity * 100)}%
                    </span>
                  )}
                </Badge>
              )}
              <span className="text-xs text-gray-400">
                Conf: <span className="font-medium text-gray-600">{formatConfidence(detection.confidence)}</span>
              </span>
            </div>
            {hasAttrs && (
              <button
                onClick={() => setExpanded(e => !e)}
                className="p-1 text-gray-400 hover:text-gray-600 transition-colors"
                aria-label="Toggle attributes"
              >
                {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            )}
          </div>

          <button
            onClick={() => onSeek?.(detection.timestamp)}
            className="flex items-center gap-1.5 mt-1.5 text-xs text-blue-600 hover:text-blue-800 transition-colors"
          >
            <Clock size={12} />
            {formatTimestamp(detection.timestamp)}
          </button>

          {detection.trackId && (
            <p className="text-xs text-gray-400 mt-1">Track #{detection.trackId}</p>
          )}

          {/* Inline colour summary */}
          {!expanded && isPerson && (
            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
              {attrs.shirtColor && attrs.shirtColor !== 'unknown' && (
                <div className="flex items-center gap-1">
                  <span className={`w-2.5 h-2.5 rounded-full ${getColorBg(attrs.shirtColor)}`} />
                  <span className="text-xs text-gray-400">shirt</span>
                </div>
              )}
              {attrs.pantColor && attrs.pantColor !== 'unknown' && (
                <div className="flex items-center gap-1">
                  <span className={`w-2.5 h-2.5 rounded-full ${getColorBg(attrs.pantColor)}`} />
                  <span className="text-xs text-gray-400">pants</span>
                </div>
              )}
              {attrs.hairType && attrs.hairType !== 'unknown' && (
                <span className="text-xs text-gray-400 capitalize">{attrs.hairType} hair</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Expanded attributes */}
      {expanded && hasAttrs && (
        <div className="px-4 pb-4 border-t border-gray-50 pt-3">
          <p className="text-xs font-semibold text-gray-500 mb-2 uppercase tracking-wide">
            {isPerson ? 'Person attributes' : 'Vehicle attributes'}
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            {attrList.map(({ key, label, colorBg }) => (
              <AttrChip key={key} label={label} value={attrs[key]} colorBg={colorBg} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
