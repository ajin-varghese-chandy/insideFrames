/**
 * Maps clothing/object color names to Tailwind CSS utility classes.
 * Used for color swatches in the search form and detection attribute display.
 */

import { formatObjectType, isAnimalType, isPersonType, isVehicleType } from './objectClasses';

export const COLOR_MAP = {
  red:    { bg: 'bg-red-500',    ring: 'ring-red-400',    label: 'Red',    hex: '#ef4444' },
  orange: { bg: 'bg-orange-500', ring: 'ring-orange-400', label: 'Orange', hex: '#f97316' },
  yellow: { bg: 'bg-yellow-400', ring: 'ring-yellow-300', label: 'Yellow', hex: '#facc15' },
  green:  { bg: 'bg-green-500',  ring: 'ring-green-400',  label: 'Green',  hex: '#22c55e' },
  blue:   { bg: 'bg-blue-500',   ring: 'ring-blue-400',   label: 'Blue',   hex: '#3b82f6' },
  purple: { bg: 'bg-purple-500', ring: 'ring-purple-400', label: 'Purple', hex: '#a855f7' },
  pink:   { bg: 'bg-pink-400',   ring: 'ring-pink-300',   label: 'Pink',   hex: '#f472b6' },
  white:  { bg: 'bg-white border border-gray-300', ring: 'ring-gray-300', label: 'White', hex: '#ffffff' },
  gray:   { bg: 'bg-gray-400',   ring: 'ring-gray-300',   label: 'Gray',   hex: '#9ca3af' },
  black:  { bg: 'bg-gray-900',   ring: 'ring-gray-700',   label: 'Black',  hex: '#111827' },
  brown:  { bg: 'bg-amber-800',  ring: 'ring-amber-700',  label: 'Brown',  hex: '#92400e' },
};

export const COLOR_NAMES = Object.keys(COLOR_MAP);

/**
 * Get Tailwind bg class for a color name.
 * Falls back to bg-gray-200 for unknown colors.
 */
export function getColorBg(colorName) {
  return COLOR_MAP[colorName?.toLowerCase()]?.bg ?? 'bg-gray-200';
}

/**
 * Get a human-readable label for a color name.
 */
export function getColorLabel(colorName) {
  return COLOR_MAP[colorName?.toLowerCase()]?.label ?? colorName ?? 'Unknown';
}

/**
 * Get a hex value for a color name (for inline styles when needed).
 */
export function getColorHex(colorName) {
  return COLOR_MAP[colorName?.toLowerCase()]?.hex ?? '#9ca3af';
}

/**
 * Map object detection types to badge color classes.
 */
export const OBJECT_TYPE_COLORS = {
  Person:     { bg: 'bg-blue-100',   text: 'text-blue-700',   border: 'border-blue-200',   hex: '#2563eb', soft: '#dbeafe' },
  Car:        { bg: 'bg-green-100',  text: 'text-green-700',  border: 'border-green-200',  hex: '#16a34a', soft: '#dcfce7' },
  Motorcycle: { bg: 'bg-orange-100', text: 'text-orange-700', border: 'border-orange-200', hex: '#ea580c', soft: '#ffedd5' },
  Truck:      { bg: 'bg-red-100',    text: 'text-red-700',    border: 'border-red-200',    hex: '#dc2626', soft: '#fee2e2' },
  Bus:        { bg: 'bg-purple-100', text: 'text-purple-700', border: 'border-purple-200', hex: '#7c3aed', soft: '#f3e8ff' },
  Bicycle:    { bg: 'bg-yellow-100', text: 'text-yellow-700', border: 'border-yellow-200', hex: '#ca8a04', soft: '#fef9c3' },
  Animal:     { bg: 'bg-pink-100',   text: 'text-pink-700',   border: 'border-pink-200',   hex: '#db2777', soft: '#fce7f3' },
  Other:      { bg: 'bg-gray-100',   text: 'text-gray-700',   border: 'border-gray-200',   hex: '#4b5563', soft: '#f3f4f6' },
};

export function getObjectTypeStyle(type) {
  const key = String(type ?? '').trim().toLowerCase();
  if (isPersonType(key)) return OBJECT_TYPE_COLORS.Person;
  if (isAnimalType(key)) return OBJECT_TYPE_COLORS.Animal;
  if (isVehicleType(key)) {
    return OBJECT_TYPE_COLORS[formatObjectType(key)] ?? OBJECT_TYPE_COLORS.Car;
  }
  return (
    OBJECT_TYPE_COLORS[formatObjectType(key)] ?? {
      bg: 'bg-gray-100',
      text: 'text-gray-700',
      border: 'border-gray-200',
      hex: '#4b5563',
      soft: '#f3f4f6',
    }
  );
}
