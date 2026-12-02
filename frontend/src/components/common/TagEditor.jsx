import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';

export default function TagEditor({ tags = [], onChange, disabled = false, placeholder = 'Add a tag…' }) {
  const [value, setValue] = useState('');

  const addTag = (raw) => {
    const tag = String(raw || '').trim().toLowerCase();
    if (!tag) return;
    if (tags.includes(tag)) {
      setValue('');
      return;
    }
    onChange([...tags, tag]);
    setValue('');
  };

  const removeTag = (tag) => {
    onChange(tags.filter((t) => t !== tag));
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      addTag(value);
    } else if (event.key === 'Backspace' && !value && tags.length) {
      removeTag(tags[tags.length - 1]);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700"
          >
            {tag}
            {!disabled && (
              <button
                type="button"
                onClick={() => removeTag(tag)}
                className="rounded-full p-0.5 hover:bg-blue-100"
                aria-label={`Remove tag ${tag}`}
              >
                <X size={12} />
              </button>
            )}
          </span>
        ))}
        {tags.length === 0 && (
          <span className="text-xs text-gray-500">No tags yet.</span>
        )}
      </div>
      {!disabled && (
        <div className="flex gap-2">
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="min-h-9 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <button
            type="button"
            onClick={() => addTag(value)}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
          >
            <Plus size={14} />
            Add
          </button>
        </div>
      )}
    </div>
  );
}