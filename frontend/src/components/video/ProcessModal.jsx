import React, { useEffect, useMemo, useState } from 'react';
import { Check, Cpu, RefreshCw } from 'lucide-react';
import Modal from '../common/Modal';
import Button from '../common/Button';
import {
  ALL_OBJECT_CLASSES,
  DEFAULT_OBJECT_CLASSES,
  OBJECT_CLASS_GROUPS,
  formatObjectType,
} from '../../utils/objectClasses';

function ClassPicker({ selected, onChange }) {
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const toggleClass = (name) => {
    onChange(selectedSet.has(name)
      ? selected.filter((value) => value !== name)
      : [...selected, name]);
  };

  const toggleGroup = (group) => {
    const allSelected = group.classes.every((name) => selectedSet.has(name));
    onChange(allSelected
      ? selected.filter((value) => !group.classes.includes(value))
      : [...new Set([...selected, ...group.classes])]);
  };

  return (
    <fieldset className="space-y-2">
      <legend className="sr-only">Objects to detect</legend>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-gray-700">Objects to detect</span>
        <div className="flex items-center gap-2 text-[11px]">
          <span className="tabular-nums text-gray-500">
            {selected.length} of {ALL_OBJECT_CLASSES.length}
          </span>
          <button type="button" onClick={() => onChange(DEFAULT_OBJECT_CLASSES)} className="font-medium text-blue-700 hover:underline">
            Default
          </button>
          <button type="button" onClick={() => onChange(ALL_OBJECT_CLASSES)} className="font-medium text-blue-700 hover:underline">
            All
          </button>
        </div>
      </div>

      <div className="max-h-52 space-y-2.5 overflow-y-auto rounded-lg border border-gray-200 bg-white p-2.5">
        {OBJECT_CLASS_GROUPS.map((group) => {
          const selectedCount = group.classes.filter((name) => selectedSet.has(name)).length;
          const allSelected = selectedCount === group.classes.length;
          return (
            <div key={group.id}>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-gray-700">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => toggleGroup(group)}
                  className="h-3.5 w-3.5 shrink-0 rounded border-gray-300 accent-blue-600"
                />
                <span>{group.label}</span>
                <span className="tabular-nums text-[11px] font-normal text-gray-400">
                  {selectedCount}/{group.classes.length}
                </span>
              </label>
              <div className="mt-1 flex flex-wrap gap-1 pl-5">
                {group.classes.map((name) => {
                  const active = selectedSet.has(name);
                  return (
                    <label key={name} className="cursor-pointer">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleClass(name)}
                        className="peer sr-only"
                      />
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-blue-500 ${
                          active
                            ? 'border-blue-300 bg-blue-50 text-blue-700'
                            : 'border-gray-200 bg-white text-gray-500 hover:border-gray-300'
                        }`}
                      >
                        {active && <Check size={10} aria-hidden="true" />}
                        {formatObjectType(name)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-gray-500">
        {selected.length === 0
          ? 'Select at least one object class to start analysis.'
          : 'Pick what matters for this video. More classes means more detections and a slower run.'}
      </p>
    </fieldset>
  );
}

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
  const [objectClasses, setObjectClasses] = useState(DEFAULT_OBJECT_CLASSES);

  useEffect(() => {
    if (!isOpen) return;
    setFrameInterval(initialSettings?.frameInterval ?? 2);
    setConfidenceThreshold(initialSettings?.confidenceThreshold ?? 0.25);
    setObjectClasses(
      Array.isArray(initialSettings?.objectClasses) && initialSettings.objectClasses.length
        ? initialSettings.objectClasses
        : DEFAULT_OBJECT_CLASSES
    );
  }, [isOpen, initialSettings]);

  if (!isOpen) return null;

  const selectedSet = new Set(objectClasses);
  const orderedClasses = ALL_OBJECT_CLASSES.filter((name) => selectedSet.has(name));

  const handleSubmit = (e) => {
    e.preventDefault();
    onConfirm({
      frameInterval: Number(frameInterval),
      confidenceThreshold: Number(confidenceThreshold),
      objectClasses: orderedClasses,
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isReprocess ? 'Reprocess video' : 'Start analysis'}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-gray-600">
          {isReprocess
            ? 'Detection, tracking, and event analysis will run again. Existing detections, events, and reviews are replaced when the new run finishes.'
            : 'Choose how frames are sampled and what the detector should look for before queueing this video.'}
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

          <ClassPicker selected={objectClasses} onChange={setObjectClasses} />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            icon={isReprocess ? RefreshCw : Cpu}
            isLoading={isLoading}
            disabled={orderedClasses.length === 0}
          >
            {isReprocess ? 'Reprocess' : 'Start processing'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
