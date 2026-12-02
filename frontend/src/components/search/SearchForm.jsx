import React, { useState } from 'react';
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react';
import Button from '../common/Button';
import { COLOR_NAMES } from '../../utils/colors';
import { OBJECT_TYPE_AGGREGATES, OBJECT_TYPE_GROUPS, isPersonType, isVehicleType } from '../../utils/objectClasses';
import { EMPTY_FILTERS, buildSearchPayload } from '../../utils/searchFilters';

const PERSON_FILTERS = [
  { key: 'shirt_color', label: 'Shirt color', options: COLOR_NAMES },
  { key: 'pant_color', label: 'Pants color', options: COLOR_NAMES },
  { key: 'hair_color', label: 'Hair color', options: ['black', 'brown', 'blonde', 'gray', 'white', 'red', 'auburn', 'blue', 'green', 'pink'] },
  { key: 'hair_type', label: 'Hair type', options: ['straight', 'wavy', 'curly', 'bald'] },
  { key: 'skin_color', label: 'Skin tone', options: ['light', 'medium', 'olive', 'dark'] },
];

const FIELD_CLASS = 'min-h-10 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';
const LABEL_CLASS = 'block space-y-1.5 text-sm font-medium text-gray-700';

function AttributeSelect({ label, options, value, onChange }) {
  return (
    <label className={LABEL_CLASS}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={FIELD_CLASS}>
        <option value="">Any</option>
        {value && !options.includes(value) && <option value={value}>{value}</option>}
        {options.map((option) => (
          <option key={option} value={option}>{option.charAt(0).toUpperCase() + option.slice(1)}</option>
        ))}
      </select>
    </label>
  );
}

function VideoFilter({ library, selectedIds, onChange }) {
  const [name, setName] = useState('');
  const matchingVideos = library.videos.filter((video) =>
    (video.originalName ?? video.name ?? '').toLowerCase().includes(name.trim().toLowerCase())
  );

  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-medium text-gray-700">Videos</legend>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-gray-600">{selectedIds.length ? `${selectedIds.length} selected` : 'All videos'}</span>
        {selectedIds.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="font-medium text-blue-700 hover:underline">
            Use all videos
          </button>
        )}
      </div>
      {library.videos.length > 0 && (
        <>
          <input
            type="search"
            aria-label="Filter video list by name"
            placeholder="Find a video by name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.preventDefault();
            }}
            className={FIELD_CLASS}
          />
          <div className="max-h-44 overflow-y-auto rounded-lg border border-gray-200">
            {matchingVideos.length ? (
              matchingVideos.map((video) => {
                const id = video._id ?? video.id;
                const selected = selectedIds.includes(id);
                return (
                  <label key={id} className="flex min-h-9 cursor-pointer items-center gap-2.5 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => onChange(selected ? selectedIds.filter((value) => value !== id) : [...selectedIds, id])}
                      className="h-4 w-4 shrink-0 rounded border-gray-300 accent-blue-600"
                    />
                    <span className="break-all">{video.originalName ?? video.name}</span>
                  </label>
                );
              })
            ) : (
              <p className="px-3 py-2 text-sm text-gray-600">
                {library.hasNextPage ? 'No match in the videos loaded so far.' : 'No matching videos.'}
              </p>
            )}
          </div>
        </>
      )}
      {library.isPending && <p role="status" className="text-sm text-gray-600">Loading videos…</p>}
      {!library.isPending && !library.isError && !library.videos.length && (
        <p className="text-sm text-gray-600">Your library is empty.</p>
      )}
      {library.isError && <p role="status" className="text-sm text-red-700">Couldn’t load videos.</p>}
      {library.hasNextPage && (
        <Button type="button" variant="secondary" size="sm" isLoading={library.isFetchingNextPage} onClick={() => library.fetchNextPage()}>
          Load more videos
        </Button>
      )}
      {library.isError && !library.hasNextPage && (
        <Button type="button" variant="secondary" size="sm" onClick={() => library.refetch()}>
          Retry loading videos
        </Button>
      )}
    </fieldset>
  );
}

export default function SearchForm({
  library, people = [], filters, onChange, onSearch, isLoading, advancedOpen, onToggleAdvanced, focusRef,
}) {
  const set = (key, value) => onChange({ ...filters, [key]: value });
  const objectType = filters.object_types[0] ?? '';
  const showPersonFilters = !objectType || isPersonType(objectType);
  const showVehicleFilters = !objectType || isVehicleType(objectType);
  const advancedCount = Object.keys(EMPTY_FILTERS).filter((key) => {
    if (['object_types', 'video_ids', 'date', 'camera'].includes(key)) return false;
    return filters[key] !== EMPTY_FILTERS[key];
  }).length;
  const invalidTime = Boolean(filters.time_start && filters.time_end && filters.time_end < filters.time_start);

  const selectObjectType = (value) => {
    const next = { ...filters, object_types: value ? [value] : [] };
    if (value && !isPersonType(value)) {
      PERSON_FILTERS.forEach(({ key }) => { next[key] = ''; });
      next.person_id = '';
    }
    if (value && !isVehicleType(value)) next.vehicle_color = '';
    onChange(next);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (invalidTime) {
      if (!advancedOpen) onToggleAdvanced();
      return;
    }
    onSearch(buildSearchPayload(filters));
  };

  return (
    <form aria-label="Video search" onSubmit={handleSubmit} className="scroll-mt-4 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-4 p-4 sm:p-5">

        <div className="grid w-full items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <label className={LABEL_CLASS}>
            <span>Object type</span>
            <select ref={focusRef} value={objectType} onChange={(e) => selectObjectType(e.target.value)} className={FIELD_CLASS}>
              {OBJECT_TYPE_AGGREGATES.map(({ label, value }) => (
                <option key={label} value={value}>{label}</option>
              ))}
              {OBJECT_TYPE_GROUPS.map((group) => (
                <optgroup key={group.id} label={group.label}>
                  {group.options.map(({ label, value }) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="min-w-0 space-y-1.5">
            <span id="search-videos-label" className="text-sm font-medium text-gray-700">Videos</span>
            <details className="group rounded-lg border border-gray-300 bg-white">
              <summary aria-labelledby="search-videos-label search-videos-value" className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 [&::-webkit-details-marker]:hidden">
                <span id="search-videos-value">{filters.video_ids.length ? `${filters.video_ids.length} selected` : 'All videos'}</span>
                <ChevronDown size={16} aria-hidden="true" className="shrink-0 group-open:rotate-180" />
              </summary>
              <div className="border-t border-gray-200 p-3">
                <VideoFilter library={library} selectedIds={filters.video_ids} onChange={(ids) => set('video_ids', ids)} />
              </div>
            </details>
          </div>
                <label className={LABEL_CLASS}>
                  <span>Recording date</span>
                  <input type="date" value={filters.date} onChange={(e) => set('date', e.target.value)} className={FIELD_CLASS} />
                </label>
                <label className={LABEL_CLASS}>
                  <span>Source or location</span>
                  <input
                    type="search"
                    value={filters.camera}
                    onChange={(e) => set('camera', e.target.value)}
                    placeholder="e.g. Scene 2, Main stage, Kitchen"
                    className={FIELD_CLASS}
                  />
                </label>

        </div>

        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          <Button type="submit" isLoading={isLoading} icon={Search} className="w-full sm:w-auto">
            {isLoading ? 'Searching…' : 'Search videos'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            icon={SlidersHorizontal}
            aria-expanded={advancedOpen}
            aria-controls="search-advanced-filters"
            onClick={onToggleAdvanced}
          >
            More filters{advancedCount ? ` (${advancedCount})` : ''}
            <ChevronDown size={16} aria-hidden="true" className={advancedOpen ? 'rotate-180' : ''} />
          </Button>
          {(advancedCount > 0 || objectType || filters.video_ids.length > 0 || filters.date || filters.camera) && (
            <Button type="button" variant="ghost" onClick={() => onChange(EMPTY_FILTERS)}>
              Clear filters
            </Button>
          )}
        </div>
      </div>

      <div id="search-advanced-filters" hidden={!advancedOpen} className="border-t border-gray-200 bg-gray-50 p-4 sm:p-5">
        {advancedOpen && (
          <div>
            <div className="grid items-start gap-5 md:grid-cols-2">
              <fieldset className="min-w-0 space-y-2">
                <legend className="text-sm font-medium text-gray-700">Time from video start</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {['start', 'end'].map((bound) => (
                    <label key={bound} className={LABEL_CLASS}>
                      <span className="text-xs">{bound === 'start' ? 'From' : 'To'}</span>
                      <input
                        type="time"
                        value={filters[`time_${bound}`]}
                        onChange={(e) => set(`time_${bound}`, e.target.value)}
                        aria-invalid={invalidTime || undefined}
                        aria-describedby={invalidTime ? 'search-time-error' : undefined}
                        className={FIELD_CLASS}
                      />
                    </label>
                  ))}
                </div>
                {invalidTime && <p id="search-time-error" role="alert" className="text-sm text-red-700">End time must be at or after the start time.</p>}
              </fieldset>

              <label className={LABEL_CLASS}>
                <span className="flex justify-between gap-2">
                  <span>Minimum confidence</span>
                  <span>{Math.round(filters.min_confidence * 100)}%</span>
                </span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={filters.min_confidence}
                  aria-valuetext={`${Math.round(filters.min_confidence * 100)} percent`}
                  onChange={(e) => set('min_confidence', Number(e.target.value))}
                  className="h-6 w-full accent-blue-600"
                />
              </label>

              {(showPersonFilters || showVehicleFilters) && (
                <fieldset className="min-w-0 md:col-span-2">
                  <legend className="mb-2 text-sm font-medium text-gray-700">Appearance</legend>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {showPersonFilters && people.length > 0 && (
                      <label className={LABEL_CLASS}>
                        <span>Registered person</span>
                        <select
                          value={filters.person_id}
                          onChange={(e) => set('person_id', e.target.value)}
                          className={FIELD_CLASS}
                        >
                          <option value="">Anyone</option>
                          {people.map((p) => (
                            <option key={p._id} value={p._id}>{p.name}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    {showPersonFilters && PERSON_FILTERS.map(({ key, label, options }) => (
                      <AttributeSelect key={key} label={label} options={options} value={filters[key]} onChange={(value) => set(key, value)} />
                    ))}
                    {showVehicleFilters && (
                      <AttributeSelect label="Vehicle color" options={COLOR_NAMES} value={filters.vehicle_color} onChange={(value) => set('vehicle_color', value)} />
                    )}
                  </div>
                </fieldset>
              )}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className={LABEL_CLASS}>
                <span>Tags</span>
                <input
                  type="text"
                  value={filters.tags}
                  onChange={(e) => set('tags', e.target.value)}
                  placeholder="e.g. incident, red-car"
                  className={FIELD_CLASS}
                />
              </label>
            </div>
          </div>
        )}
      </div>
      {advancedOpen && (
        <div className="flex justify-end border-t border-gray-200 bg-white px-4 py-3 sm:hidden">
          <Button type="submit" isLoading={isLoading} icon={Search} className="w-full">
            {isLoading ? 'Searching…' : 'Search videos'}
          </Button>
        </div>
      )}
    </form>
  );
}
