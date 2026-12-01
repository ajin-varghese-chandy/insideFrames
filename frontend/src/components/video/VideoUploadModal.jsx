import React, { useState, useRef, useCallback } from 'react';
import { UploadCloud, X, FileVideo, CheckCircle } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Modal from '../common/Modal';
import Button from '../common/Button';
import { videosApi } from '../../api/videos';
import { formatBytes } from '../../utils/formatters';

const ACCEPTED = ['video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/x-matroska', 'video/matroska', 'video/webm', '.mkv'];

function DropZone({ file, onFile, onClear }) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) onFile(dropped);
  }, [onFile]);

  if (file) {
    return (
      <div className="flex items-center gap-3 p-4 bg-blue-50 border border-blue-200 rounded-xl">
        <FileVideo size={24} className="text-blue-600 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-900 truncate">{file.name}</p>
          <p className="text-xs text-gray-500">{formatBytes(file.size)}</p>
        </div>
        <button
          type="button"
          aria-label="Remove selected video"
          onClick={onClear}
          className="p-1 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-white dark:hover:bg-slate-800 dark:hover:text-white transition-colors"
        >
          <X size={16} />
        </button>
      </div>
    );
  }

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
      className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
        dragging
          ? 'border-blue-400 bg-blue-50'
          : 'border-gray-200 hover:border-blue-300 hover:bg-gray-50'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={ACCEPTED.join(',')}
        onChange={(e) => e.target.files[0] && onFile(e.target.files[0])}
      />
      <UploadCloud size={36} aria-hidden="true" className={`mx-auto mb-3 ${dragging ? 'text-blue-500 dark:text-blue-300' : 'text-gray-500 dark:text-slate-300'}`} />
      <p className="text-sm font-medium text-gray-700 mb-1">
        Drop a video file here, or <span className="text-blue-600">browse</span>
      </p>
      <p className="text-xs text-gray-400">MP4, MOV, AVI, MKV, WebM</p>
    </div>
  );
}

export default function VideoUploadModal({ isOpen, onClose }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(false);
  const [form, setForm] = useState({
    name: '',
    location: '',
    cameraName: '',
    recordingDate: '',
  });

  const uploadMutation = useMutation({
    mutationFn: (formData) => videosApi.uploadVideo(formData, setProgress),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['videos'] });
      setDone(true);
    },
  });

  const handleFileSelect = (f) => {
    setFile(f);
    if (!form.name) {
      setForm((prev) => ({
        ...prev,
        name: f.name.replace(/\.[^.]+$/, ''),
      }));
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!file) return;

    const fd = new FormData();
    fd.append('video', file);
    fd.append('name', form.name || file.name);
    if (form.location)     fd.append('location', form.location);
    if (form.cameraName)   fd.append('cameraName', form.cameraName);
    if (form.recordingDate) fd.append('recordingDate', form.recordingDate);

    uploadMutation.mutate(fd);
  };

  const handleClose = () => {
    setFile(null);
    setProgress(0);
    setDone(false);
    setForm({ name: '', location: '', cameraName: '', recordingDate: '' });
    uploadMutation.reset();
    onClose();
  };

  const isUploading = uploadMutation.isPending;
  const error = uploadMutation.error;

  return (
    <Modal
      isOpen={isOpen}
      onClose={!isUploading ? handleClose : undefined}
      title="Upload Video"
      size="md"
    >
      {done ? (
        <div className="py-8 flex flex-col items-center text-center gap-4">
          <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
            <CheckCircle size={32} className="text-green-600" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-gray-900 mb-1">Upload complete!</h3>
            <p className="text-sm text-gray-500">Your video has been uploaded successfully.</p>
          </div>
          <Button onClick={handleClose}>Done</Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <DropZone
            file={file}
            onFile={handleFileSelect}
            onClear={() => setFile(null)}
          />

          {/* Upload progress */}
          {isUploading && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-gray-500">
                <span>Uploading…</span>
                <span>{progress}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-blue-600 h-full rounded-full transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {error.response?.data?.message ?? error.message ?? 'Upload failed. Please try again.'}
            </div>
          )}

          {/* Metadata fields */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Video name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Enter a descriptive name"
                className="w-full bg-white text-gray-900 placeholder:text-gray-500 disabled:opacity-60 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                required
                disabled={isUploading}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Location</label>
                <input
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                  placeholder="e.g. Main stage, Kitchen"
                  className="w-full bg-white text-gray-900 placeholder:text-gray-500 disabled:opacity-60 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  disabled={isUploading}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Source name</label>
                <input
                  type="text"
                  value={form.cameraName}
                  onChange={(e) => setForm((p) => ({ ...p, cameraName: e.target.value }))}
                  placeholder="e.g. Wide shot, Phone clip"
                  className="w-full bg-white text-gray-900 placeholder:text-gray-500 disabled:opacity-60 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  disabled={isUploading}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Recording date</label>
              <input
                type="date"
                value={form.recordingDate}
                onChange={(e) => setForm((p) => ({ ...p, recordingDate: e.target.value }))}
                className="w-full bg-white text-gray-900 placeholder:text-gray-500 disabled:opacity-60 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                disabled={isUploading}
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={handleClose}
              disabled={isUploading}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              isLoading={isUploading}
              disabled={!file || isUploading}
              icon={UploadCloud}
            >
              {isUploading ? `Uploading ${progress}%` : 'Upload video'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
