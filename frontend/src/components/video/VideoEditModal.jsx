import React, { useEffect, useState } from 'react';
import Modal from '../common/Modal';
import Button from '../common/Button';
import { useUpdateVideo } from '../../hooks/useVideos';

export default function VideoEditModal({ isOpen, onClose, video }) {
  const updateMutation = useUpdateVideo();
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [cameraName, setCameraName] = useState('');
  const [recordingDate, setRecordingDate] = useState('');

  useEffect(() => {
    if (!isOpen || !video) return;
    setName(video.originalName || '');
    setLocation(video.location || '');
    setCameraName(video.cameraName || '');
    setRecordingDate(video.recordingDate ? String(video.recordingDate).slice(0, 10) : '');
    updateMutation.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, video]);

  if (!isOpen || !video) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    await updateMutation.mutateAsync({
      id: video._id,
      name: name.trim(),
      location: location.trim(),
      cameraName: cameraName.trim(),
      recordingDate: recordingDate || null,
    });
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Edit video details" size="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="edit-video-name" className="mb-1 block text-xs font-medium text-gray-700">
            Video name <span className="text-red-500">*</span>
          </label>
          <input
            id="edit-video-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={200}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="edit-video-location" className="mb-1 block text-xs font-medium text-gray-700">
              Location
            </label>
            <input
              id="edit-video-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Main stage, Kitchen"
              maxLength={200}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="edit-video-camera" className="mb-1 block text-xs font-medium text-gray-700">
              Source name
            </label>
            <input
              id="edit-video-camera"
              type="text"
              value={cameraName}
              onChange={(e) => setCameraName(e.target.value)}
              placeholder="e.g. Wide shot, Phone clip"
              maxLength={200}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div>
          <label htmlFor="edit-video-date" className="mb-1 block text-xs font-medium text-gray-700">
            Recording date
          </label>
          <input
            id="edit-video-date"
            type="date"
            value={recordingDate}
            onChange={(e) => setRecordingDate(e.target.value)}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {updateMutation.isError && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {updateMutation.error?.response?.data?.message ?? 'Could not update video details.'}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={updateMutation.isPending} disabled={!name.trim()}>
            Save changes
          </Button>
        </div>
      </form>
    </Modal>
  );
}
