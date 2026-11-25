import React, { useState, useEffect } from 'react';
import {
  Search, SlidersHorizontal, X, ChevronDown,
  User, Car, Bike, Truck, Bus, PawPrint,
} from 'lucide-react';
import Button from '../common/Button';
import { COLOR_NAMES, COLOR_MAP } from '../../utils/colors';
import {
  EMPTY_FILTERS,
  buildSearchPayload,
} from '../../utils/searchFilters';

const OBJECT_TYPES = [
  { label: 'Person',     Icon: User      },
  { label: 'Car',        Icon: Car       },
  { label: 'Motorcycle', Icon: Bike      },
  { label: 'Truck',      Icon: Truck     },
  { label: 'Bus',        Icon: Bus       },
  { label: 'Bicycle',    Icon: Bike      },
  { label: 'Animal',     Icon: PawPrint  },
];

const HAIR_COLORS = [
  'black', 'brown', 'blonde', 'gray', 'white', 'red', 'auburn', 'blue', 'green', 'pink',
];

const HAIR_TYPES = ['straight', 'wavy', 'curly', 'bald'];

const SKIN_TONES = [
  { value: 'light',  label: 'Light',  bg: 'bg-amber-100'  },
  { value: 'medium', label: 'Medium', bg: 'bg-amber-300'  },
  { value: 'olive',  label: 'Olive',  bg: 'bg-yellow-600' },
  { value: 'dark',   label: 'Dark',   bg: 'bg-amber-800'  },
];

function Section({ title, children, compact = false }) {
  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{title}</h3>
      {children}
    </div>
  );
}

function ColorSwatch({ color, label, bg, selected, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className={`h-7 w-7 rounded-full transition-all ${bg} ${
        selected
          ? 'ring-2 ring-offset-2 ring-indigo-500 scale-110'
          : 'ring-1 ring-gray-200 hover:scale-110'
      }`}
      aria-label={label}
      aria-pressed={selected}
    />
  );
}

export default function SearchForm({ videos = [], onSearch, isLoading, externalFilters }) {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const set = (key, value) => setFilters((prev) => ({ ...prev, [key]: value }));

  const toggleArray = (key, value) =>
    setFilters((prev) => {
      const arr = prev[key];
      return {
        ...prev,
        [key]: arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value],
      };
    });

  // Sync with preset/history clicks coming from the parent
  useEffect(() => {
    if (!externalFilters) return;
    setFilters({ ...EMPTY_FILTERS, ...externalFilters });
    // reveal advanced panel if any appearance filter is set
    const hasAdvanced = [
      'shirt_color', 'pant_color', 'skin_color', 'hair_color', 'hair_type', 'vehicle_color',
    ].some((k) => externalFilters[k]);
    if (hasAdvanced) setShowAdvanced(true);
  }, [externalFilters]);

  const handleSubmit = (e) => {
    e?.preventDefault?.();
    onSearch(buildSearchPayload(filters));
  };

  const handleReset = () => setFilters(EMPTY_FILTERS);

  const showPersonFilters =
    filters.object_types.length === 0 ||
    filters.object_types.some((t) => t.toLowerCase() === 'person');

  const showVehicleFilters =
    filters.object_types.length === 0 ||
    filters.object_types.some((t) =>
      ['car', 'motorcycle', 'truck', 'bus', 'bicycle'].includes(t.toLowerCase())
    );

  const activeCount = Object.entries(filters).reduce((n, [k, v]) => {
    if (Array.isArray(v)) return n + (v.length ? 1 : 0);
    if (k === 'min_confidence') return n + (v !== 0.3 ? 1 : 0);
    return n + (v !== '' ? 1 : 0);
  }, 0);

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-5 rounded-xl border border-gray-100 bg-white p-5 shadow-sm"
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 font-semibold text-gray-700">
          <SlidersHorizontal size={18} className="text-indigo-600" />
          <span>Search filters</span>
          {activeCount > 0 && (
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-600">
              {activeCount} active
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="flex items-center gap-1 text-xs text-gray-400 transition-colors hover:text-gray-600"
        >
          <X size={12} /> Reset
        </button>
      </div>

      {/* Videos */}
      {videos.length > 0 && (
        <Section title="Videos">
          <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
            {videos.map((v) => (
              <label key={v._id ?? v.id} className="group flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={filters.video_ids.includes(v._id ?? v.id)}
                  onChange={() => toggleArray('video_ids', v._id ?? v.id)}
                  className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="truncate text-sm text-gray-700 group-hover:text-gray-900">
                  {v.originalName ?? v.name}
                </span>
              </label>
            ))}
          </div>
        </Section>
      )}

      {/* Date & time */}
      <Section title="Date & time">
        <input
          type="date"
          value={filters.date}
          onChange={(e) => set('date', e.target.value)}
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
        />
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-xs text-gray-500">From</label>
            <input
              type="time"
              value={filters.time_start}
              onChange={(e) => set('time_start', e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-gray-500">To</label>
            <input
              type="time"
              value={filters.time_end}
              onChange={(e) => set('time_end', e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
            />
          </div>
        </div>
      </Section>

      {/* Object types */}
      <Section title="Object type">
        <div className="grid grid-cols-2 gap-1.5">
          {OBJECT_TYPES.map(({ label, Icon }) => {
            const selected = filters.object_types.includes(label);
            return (
              <button
                key={label}
                type="button"
                onClick={() => toggleArray('object_types', label)}
                aria-pressed={selected}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm font-medium transition-colors ${
                  selected
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                <Icon size={14} />
                {label}
              </button>
            );
          })}
        </div>
      </Section>

      {/* Min confidence */}
      <Section title="Min confidence">
        <div className="flex items-center gap-3">
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={filters.min_confidence}
            onChange={(e) => set('min_confidence', parseFloat(e.target.value))}
            className="flex-1 accent-indigo-600"
          />
          <span className="w-10 text-right text-sm font-medium text-gray-700">
            {(filters.min_confidence * 100).toFixed(0)}%
          </span>
        </div>
      </Section>

      {/* Camera / location */}
      <Section title="Camera / location">
        <input
          type="text"
          value={filters.camera}
          onChange={(e) => set('camera', e.target.value)}
          placeholder="Camera name"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
        />
        <input
          type="text"
          value={filters.location}
          onChange={(e) => set('location', e.target.value)}
          placeholder="Location"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
        />
      </Section>

      {/* Advanced appearance / vehicle filters */}
      <button
        type="button"
        onClick={() => setShowAdvanced((v) => !v)}
        className="flex w-full items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-600 transition-colors hover:bg-gray-100"
      >
        <span>Appearance & vehicle filters</span>
        <ChevronDown
          size={14}
          className={`transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
        />
      </button>

      {showAdvanced && (
        <div className="space-y-5">
          {showPersonFilters && (
            <>
              <Section title="Shirt color">
                <div className="flex flex-wrap gap-2">
                  {COLOR_NAMES.map((color) => {
                    const c = COLOR_MAP[color];
                    return (
                      <ColorSwatch
                        key={color}
                        color={color}
                        label={c.label}
                        bg={c.bg}
                        selected={filters.shirt_color === color}
                        onClick={() => set('shirt_color', filters.shirt_color === color ? '' : color)}
                      />
                    );
                  })}
                </div>
                {filters.shirt_color && (
                  <p className="text-xs capitalize text-gray-400">{filters.shirt_color}</p>
                )}
              </Section>

              <Section title="Pant color">
                <div className="flex flex-wrap gap-2">
                  {COLOR_NAMES.map((color) => {
                    const c = COLOR_MAP[color];
                    return (
                      <ColorSwatch
                        key={color}
                        color={color}
                        label={c.label}
                        bg={c.bg}
                        selected={filters.pant_color === color}
                        onClick={() => set('pant_color', filters.pant_color === color ? '' : color)}
                      />
                    );
                  })}
                </div>
                {filters.pant_color && (
                  <p className="text-xs capitalize text-gray-400">{filters.pant_color}</p>
                )}
              </Section>

              <Section title="Hair color">
                <div className="flex flex-wrap gap-1.5">
                  {HAIR_COLORS.map((color) => {
                    const tailwindMap = {
                      black: 'bg-gray-900', brown: 'bg-amber-800', blonde: 'bg-yellow-300',
                      gray: 'bg-gray-400', white: 'bg-gray-100 border border-gray-300',
                      red: 'bg-red-600', auburn: 'bg-orange-800', blue: 'bg-blue-500',
                      green: 'bg-green-500', pink: 'bg-pink-400',
                    };
                    const selected = filters.hair_color === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => set('hair_color', selected ? '' : color)}
                        title={color}
                        className={`h-7 w-7 rounded-full transition-all ${tailwindMap[color] ?? 'bg-gray-200'} ${
                          selected ? 'ring-2 ring-offset-2 ring-indigo-500 scale-110' : 'ring-1 ring-gray-300 hover:scale-110'
                        }`}
                        aria-label={color}
                        aria-pressed={selected}
                      />
                    );
                  })}
                </div>
                {filters.hair_color && (
                  <p className="text-xs capitalize text-gray-400">{filters.hair_color}</p>
                )}
              </Section>

              <Section title="Hair type">
                <div className="grid grid-cols-2 gap-1">
                  {HAIR_TYPES.map((type) => (
                    <label key={type} className="group flex cursor-pointer items-center gap-2">
                      <input
                        type="radio"
                        name="hair_type"
                        value={type}
                        checked={filters.hair_type === type}
                        onChange={() => set('hair_type', filters.hair_type === type ? '' : type)}
                        className="h-3.5 w-3.5 text-indigo-600 border-gray-300 focus:ring-indigo-500"
                      />
                      <span className="text-sm capitalize text-gray-700 group-hover:text-gray-900">
                        {type}
                      </span>
                    </label>
                  ))}
                </div>
              </Section>

              <Section title="Skin tone">
                <div className="flex gap-3">
                  {SKIN_TONES.map(({ value, label, bg }) => {
                    const selected = filters.skin_color === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => set('skin_color', selected ? '' : value)}
                        className="group flex flex-col items-center gap-1"
                        aria-pressed={selected}
                        title={label}
                      >
                        <span
                          className={`h-8 w-8 rounded-full ${bg} transition-all ${
                            selected
                              ? 'ring-2 ring-offset-2 ring-indigo-500 scale-110'
                              : 'ring-1 ring-gray-300 hover:scale-110'
                          }`}
                        />
                        <span className={`text-xs ${selected ? 'font-medium text-indigo-600' : 'text-gray-500'}`}>
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Section>
            </>
          )}

          {showVehicleFilters && !showPersonFilters && (
            <Section title="Vehicle color">
              <div className="flex flex-wrap gap-2">
                {COLOR_NAMES.map((color) => {
                  const c = COLOR_MAP[color];
                  return (
                    <ColorSwatch
                      key={color}
                      color={color}
                      label={c.label}
                      bg={c.bg}
                      selected={filters.vehicle_color === color}
                      onClick={() =>
                        set('vehicle_color', filters.vehicle_color === color ? '' : color)
                      }
                    />
                  );
                })}
              </div>
              {filters.vehicle_color && (
                <p className="text-xs capitalize text-gray-400">{filters.vehicle_color}</p>
              )}
            </Section>
          )}
        </div>
      )}

      {/* Sticky submit */}
      <div className="sticky bottom-0 -mx-5 -mb-5 border-t border-gray-100 bg-white/95 px-5 py-3 backdrop-blur">
        <Button type="submit" isLoading={isLoading} icon={Search} className="w-full" size="md">
          Search
        </Button>
      </div>
    </form>
  );
}

export { EMPTY_FILTERS, buildSearchPayload };
