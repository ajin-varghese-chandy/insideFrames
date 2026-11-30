import React, { useEffect, useState } from 'react';
import { Cpu, RefreshCw } from 'lucide-react';
import Modal from '../common/Modal';
import Button from '../common/Button';

export default function ProcessModal({
  isOpen,
  onClose,
  onConfirm,
  isReprocess = false,
  isLoading = false,
  initialSettings,
}) {
  const [frameInterval, setFrameInterval] = useState(2);
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.25);

  useEffect(() => {
    if (!isOpen) return;
    setFrameInterval(initialSettings?.frameInterval ?? 2);
    setConfidenceThreshold(initialSettings?.confidenceThreshold ?? 0.25);
  }, [isOpen, initialSettings]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onConfirm({
      frameInterval: Number(frameInterval),
      confidenceThreshold: Number(confidenceThreshold),
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isReprocess ? 'Reprocess video' : 'Start analysis'}
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-gray-600">
          {isReprocess
            ? 'Detection, tracking, and incident analysis will run again. Existing detections, events, and incidents are replaced when the new run finishes.'
            : 'Configure how frames are sampled and detected before queueing this video.'}
        </p>

        <div className="space-y-3 rounded-xl border border-gray-100 bg-gray-50 p-3.5">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-gray-700">
              <label htmlFor="proc-interval">Frame interval (seconds)</label>
              <span className="tabular-nums text-gray-500">Every {frameInterval}s</span>
            </div>
            <input
              id="proc-interval"
              type="range"
              min="0.5"
              max="10"
              step="0.5"
              value={frameInterval}
              onChange={(e) => setFrameInterval(Number(e.target.value))}
              className="w-full accent-blue-600"
            />
            <div className="mt-1 flex justify-between text-[11px] text-gray-400">
              <span>0.5s (more detail)</span>
              <span>10s (faster)</span>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-gray-700">
              <label htmlFor="proc-conf">Minimum confidence</label>
              <span className="tabular-nums text-gray-500">{Math.round(confidenceThreshold * 100)}%</span>
            </div>
            <input
              id="proc-conf"
              type="range"
              min="0.1"
              max="0.9"
              step="0.05"
              value={confidenceThreshold}
              onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
              className="w-full accent-blue-600"
            />
            <div className="mt-1 flex justify-between text-[11px] text-gray-400">
              <span>10% (more recall)</span>
              <span>90% (stricter)</span>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            icon={isReprocess ? RefreshCw : Cpu}
            isLoading={isLoading}
          >
            {isReprocess ? 'Reprocess' : 'Start processing'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
