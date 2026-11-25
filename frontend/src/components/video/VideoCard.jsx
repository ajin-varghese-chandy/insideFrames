import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, Cpu, Trash2, HardDrive, MapPin, Camera, Clock } from 'lucide-react';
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
  const canProcess = !['queued', 'processing', 'completed'].includes(status);

  const thumbnailUrl = videoThumbnailUrl(video.thumbnailPath);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-md transition-shadow group">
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
          <button
            onClick={() => navigate(`/videos/${id}`)}
            className="w-12 h-12 bg-white/90 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg hover:bg-white"
          >
            <Play size={20} className="text-gray-900 ml-1" />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="p-4">
        <h3
          className="font-semibold text-gray-900 text-sm truncate mb-1 cursor-pointer hover:text-indigo-600 transition-colors"
          onClick={() => navigate(`/videos/${id}`)}
          title={name}
        >
          {name}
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

        <div className="flex items-center gap-2 pt-2 border-t border-gray-50">
          <Button size="xs" variant="secondary" icon={Play} onClick={() => navigate(`/videos/${id}`)} className="flex-1">
            View
          </Button>
          <Button
            size="xs"
            variant={canProcess ? 'primary' : 'secondary'}
            icon={Cpu}
            onClick={() => onProcess?.(id)}
            isLoading={isProcessing}
            disabled={!canProcess}
            className="flex-1"
            title={!canProcess ? `Status: ${status}` : 'Start processing'}
          >
            Process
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
