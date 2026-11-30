import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Play, Cpu, Trash2, HardDrive, MapPin, Camera, Clock, RefreshCw } from 'lucide-react';
import { StatusBadge } from '../common/Badge';
import Button from '../common/Button';
import { formatDuration, formatBytes, formatDate } from '../../utils/formatters';
import { videoThumbnailUrl } from '../../utils/thumbnails';

export default function VideoCard({ video, onProcess, onDelete, isProcessing, isDeleting }) {
  const navigate = useNavigate();
  const [imgError, setImgError] = useState(false);

  const id     = video._id;
  const name   = video.originalName;
  const status = video.processingStatus ?? 'pending';
  const isActive = ['queued', 'processing'].includes(status);
  const canProcess = !isActive;
  const isReprocess = status === 'completed';

  const thumbnailUrl = videoThumbnailUrl(video.thumbnailPath);

  return (
    <div className="group flex min-w-0 flex-col overflow-hidden rounded-lg border border-gray-200 bg-white transition-shadow hover:shadow-md">
      {/* Thumbnail */}
      <div className="relative aspect-video bg-gray-900 overflow-hidden">
        {thumbnailUrl && !imgError ? (
          <img
            src={thumbnailUrl}
            alt={name}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2">
            <Play size={32} className="text-gray-600" />
            <span className="text-xs text-gray-500 px-2 text-center truncate w-full">{name}</span>
          </div>
        )}

        {video.duration && (
          <div className="absolute bottom-2 right-2 bg-black/70 text-white text-xs px-2 py-0.5 rounded-md font-mono">
            {formatDuration(video.duration)}
          </div>
        )}

        <div className="absolute top-2 left-2">
          <StatusBadge status={status} size="sm" />
        </div>

        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
          <Link
            to={`/videos/${id}`}
            aria-label={`View ${name}`}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 opacity-0 shadow-lg transition-opacity hover:bg-white focus-visible:opacity-100 group-hover:opacity-100"
          >
            <Play size={20} className="text-gray-900 ml-1" />
          </Link>
        </div>
      </div>

      {/* Content */}
      <div className="flex flex-1 flex-col p-4">
        <h3 className="mb-1 min-w-0 text-sm font-semibold text-gray-900">
          <Link to={`/videos/${id}`} className="block truncate rounded hover:text-blue-700" title={name}>
            {name}
          </Link>
        </h3>

        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500 mb-3">
          {video.location && (
            <span className="flex items-center gap-1"><MapPin size={11} />{video.location}</span>
          )}
          {video.cameraName && (
            <span className="flex items-center gap-1"><Camera size={11} />{video.cameraName}</span>
          )}
          {video.size && (
            <span className="flex items-center gap-1"><HardDrive size={11} />{formatBytes(video.size)}</span>
          )}
        </div>

        {video.recordingDate && (
          <p className="text-xs text-gray-400 mb-3 flex items-center gap-1">
            <Clock size={11} />
            {formatDate(video.recordingDate)}
          </p>
        )}

        <div className="mt-auto flex items-center gap-2 border-t border-gray-100 pt-3">
          <Button size="xs" variant="secondary" icon={Play} onClick={() => navigate(`/videos/${id}`)} className="flex-1">
            View
          </Button>
          <Button
            size="xs"
            variant={canProcess ? (isReprocess ? 'secondary' : 'primary') : 'secondary'}
            icon={isReprocess ? RefreshCw : Cpu}
            onClick={() => onProcess?.(id)}
            isLoading={isProcessing}
            disabled={!canProcess}
            className="flex-1"
            title={
              isActive
                ? `Status: ${status}`
                : isReprocess
                  ? 'Reprocess this video'
                  : 'Start processing'
            }
          >
            {isReprocess ? 'Reprocess' : 'Process'}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            icon={Trash2}
            onClick={() => onDelete?.(video)}
            isLoading={isDeleting}
            className="text-red-400 hover:text-red-600 hover:bg-red-50"
            title="Delete video"
          />
        </div>
      </div>
    </div>
  );
}
