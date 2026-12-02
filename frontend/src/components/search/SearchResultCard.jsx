import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, Clock, Camera, MapPin, Target, User, Car, ScanFace, Tag } from 'lucide-react';
import Badge from '../common/Badge';
import Button from '../common/Button';
import { detectionsApi } from '../../api/detections';
import { formatTimestamp, formatConfidence } from '../../utils/formatters';
import { getObjectTypeStyle, getColorBg } from '../../utils/colors';
import { isPersonType, isVehicleType } from '../../utils/objectClasses';
import { detectionThumbnailUrl } from '../../utils/thumbnails';

const HAIR_COLOR_BG = {
  black:  'bg-gray-900', brown:  'bg-amber-800', blonde: 'bg-yellow-300',
  gray:   'bg-gray-400', white:  'bg-gray-100 border border-gray-300',
  red:    'bg-red-600',  auburn: 'bg-orange-800', blue:  'bg-blue-500',
  green:  'bg-green-500', pink:  'bg-pink-400',
};

const SKIN_TONE_BG = {
  light:  'bg-amber-100 border border-amber-200', medium: 'bg-amber-300',
  olive:  'bg-yellow-600', dark: 'bg-amber-800',
};

function ColorDot({ color, bgMap }) {
  if (!color || color === 'unknown') return null;
  const bg = bgMap ? (bgMap[color] ?? 'bg-gray-300') : getColorBg(color);
  return <span className={`inline-block h-3 w-3 flex-shrink-0 rounded-full ${bg}`} />;
}

function AttrRow({ label, value, colorBg }) {
  if (!value || value === 'unknown') return null;
  return (
    <div className="flex items-center gap-1.5 text-xs text-gray-600">
      <span className="text-gray-400">{label}:</span>
      {colorBg !== undefined && <ColorDot color={value} bgMap={colorBg} />}
      <span className="font-medium capitalize">{value}</span>
    </div>
  );
}

function confidenceTone(confidence) {
  const c = Number(confidence ?? 0);
  if (c >= 0.8) return 'bg-emerald-500 text-white';
  if (c >= 0.5) return 'bg-amber-500 text-white';
  return 'bg-gray-700 text-white';
}

export default function SearchResultCard({ result, layout = 'grid' }) {
  const navigate = useNavigate();
  const [imgError, setImgError] = useState(false);

  const attrs     = result.attributes ?? {};
  const objType   = result.objectType ?? 'unknown';
  const style     = getObjectTypeStyle(objType);
  const isPerson  = isPersonType(objType);
  const isVehicle = isVehicleType(objType);

  const videoId = result.video?._id ?? String(result.videoId ?? '');
  const thumbnailUrl = detectionThumbnailUrl(result.thumbnailPath);

  const handleJump = () => {
    navigate(`/videos/${videoId}?t=${result.timestamp ?? 0}`);
  };

  const handleTag = async () => {
    const current = (result.tags || []).join(', ');
    const input = window.prompt('Tags for this detection (comma separated):', current);
    if (input === null) return;
    const tags = input.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    try {
      await detectionsApi.tagDetection(result._id, tags);
    } catch (err) {
      window.alert(err?.response?.data?.message || 'Could not update tags');
    }
  };

  const badgeVariant =
    style?.text?.includes('blue')   ? 'blue'   :
    style?.text?.includes('green')  ? 'green'  :
    style?.text?.includes('orange') ? 'orange' :
    style?.text?.includes('red')    ? 'red'    :
    style?.text?.includes('purple') ? 'purple' :
    style?.text?.includes('yellow') ? 'yellow' :
    'gray';

  const Thumbnail = (
    <div className="relative aspect-video w-full overflow-hidden bg-gray-900">
      {thumbnailUrl && !imgError ? (
        <img
          src={thumbnailUrl}
          alt={`${objType} at ${formatTimestamp(result.timestamp)}`}
          loading="lazy"
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          onError={() => setImgError(true)}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          {isPerson
            ? <User size={32} className="text-gray-500" />
            : <Target size={32} className="text-gray-500" />}
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/0 to-black/0" />

      <div className="absolute left-2 top-2 flex flex-wrap items-center gap-1">
        <Badge variant={badgeVariant} size="sm">{objType}</Badge>
        {result.face?.personName && (
          <Badge variant="green" size="sm">
            <ScanFace size={11} />
            {result.face.personName}
          </Badge>
        )}
      </div>

      <div className={`absolute right-2 top-2 rounded-md px-2 py-0.5 text-[11px] font-semibold shadow-sm ${confidenceTone(result.confidence)}`}>
        {formatConfidence(result.confidence)}
      </div>

      <div className="absolute bottom-2 left-2 flex items-center gap-1 rounded-md bg-black/60 px-2 py-0.5 font-mono text-[11px] text-white backdrop-blur-sm">
        <Clock size={10} />
        {formatTimestamp(result.timestamp)}
      </div>

    </div>
  );

  const Body = (
    <div className="flex min-w-0 flex-1 flex-col gap-2.5 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="truncate text-sm font-semibold text-gray-900" title={result.video?.originalName}>
          {result.video?.originalName ?? 'Unknown video'}
        </p>
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-0.5">
        {result.video?.cameraName && (
          <span className="flex items-center gap-1 text-xs text-gray-500">
            <Camera size={11} className="text-gray-400" />
            {result.video.cameraName}
          </span>
        )}
        {result.video?.location && (
          <span className="flex items-center gap-1 text-xs text-gray-500">
            <MapPin size={11} className="text-gray-400" />
            {result.video.location}
          </span>
        )}
      </div>

      {isPerson && (
        <div className="border-t border-gray-50 pt-2">
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            <AttrRow label="Shirt" value={attrs.shirtColor} colorBg={null} />
            <AttrRow label="Pants" value={attrs.pantColor} colorBg={null} />
            <AttrRow label="Hair" value={attrs.hairColor} colorBg={HAIR_COLOR_BG} />
            <AttrRow label="Type" value={attrs.hairType} colorBg={undefined} />
            <AttrRow label="Skin" value={attrs.skinColor} colorBg={SKIN_TONE_BG} />
          </div>
        </div>
      )}

      {isVehicle && attrs.vehicleColor && attrs.vehicleColor !== 'unknown' && (
        <div className="flex items-center gap-1.5 border-t border-gray-50 pt-2 text-xs text-gray-600">
          <Car size={11} className="text-gray-400" />
          <span className="text-gray-400">Color:</span>
          <ColorDot color={attrs.vehicleColor} />
          <span className="font-medium capitalize">{attrs.vehicleColor}</span>
        </div>
      )}

      <div className="mt-auto flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          icon={Tag}
          onClick={handleTag}
          className="flex-1"
        >
          Tag
        </Button>
        <Button
          size="sm"
          variant="primary"
          icon={ExternalLink}
          iconPosition="right"
          onClick={handleJump}
          className="flex-1"
        >
          Open
        </Button>
      </div>
    </div>
  );

  if (layout === 'list') {
    return (
      <div className="group flex flex-col overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm transition-shadow hover:border-gray-200 hover:shadow-md sm:flex-row">
        <div className="sm:w-48 sm:flex-shrink-0">{Thumbnail}</div>
        <div className="flex min-w-0 flex-1 flex-col">{Body}</div>
      </div>
    );
  }

  return (
    <div className="group flex flex-col overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm transition-shadow hover:border-gray-200 hover:shadow-md">
      {Thumbnail}
      {Body}
    </div>
  );
}
