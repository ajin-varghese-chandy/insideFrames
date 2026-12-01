import React, { useState } from 'react';
import { AlertCircle, Sparkles, Wand2 } from 'lucide-react';
import Button from '../common/Button';

const EXAMPLES = [
  'A person in a red shirt on the main stage yesterday',
  'Any dog in the last 3 days',
  'A car parked near the entrance in the evening',
];

const FIELD_CLASS =
  'min-h-11 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';

/**
 * Natural-language search box. The parent turns the returned filters into a
 * normal search, so the AI is only an input method, not a separate result view.
 */
export default function AiSearchBar({ onSubmit, isLoading, error, note }) {
  const [text, setText] = useState('');

  const submit = (value) => {
    const query = (value ?? text).trim();
    if (!query || isLoading) return;
    onSubmit(query);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    submit();
  };

  const errorMessage = error?.response?.data?.message || error?.message;

  return (
    <section
      aria-labelledby="ai-search-heading"
      className="rounded-xl border border-blue-200 bg-blue-50 p-4 shadow-sm sm:p-5"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white">
            <Sparkles size={17} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="ai-search-heading" className="text-sm font-semibold text-gray-900">
              AI search
            </h2>
            <p className="text-sm text-gray-600">
              Describe what happens in your videos and we’ll fill in the filters for you.
            </p>
          </div>
        </div>

        <label htmlFor="ai-search-input" className="sr-only">
          Describe what you are looking for
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="ai-search-input"
            type="search"
            value={text}
            maxLength={500}
            onChange={(event) => setText(event.target.value)}
            placeholder="e.g. a person in a red shirt on the main stage yesterday afternoon"
            className={FIELD_CLASS}
            disabled={isLoading}
            autoComplete="off"
          />
          <Button
            type="submit"
            icon={Wand2}
            isLoading={isLoading}
            disabled={!text.trim()}
            className="shrink-0"
          >
            {isLoading ? 'Understanding…' : 'Ask AI'}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-gray-600">Try:</span>
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setText(example);
                submit(example);
              }}
              disabled={isLoading}
              className="max-w-full truncate rounded-full border border-blue-200 bg-white px-2.5 py-1 text-xs text-gray-700 hover:border-blue-300 hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-60"
            >
              {example}
            </button>
          ))}
        </div>
      </form>

      {errorMessage && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg bg-white px-3 py-2 text-sm text-red-700">
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{errorMessage}</span>
        </p>
      )}

      {note && !isLoading && (
        <div role="status" className="mt-3 rounded-lg bg-white px-3 py-2 text-sm text-gray-700">
          <p>
            <span className="font-medium text-gray-900">Interpreted as:</span>{' '}
            {note.summary || 'your description'}
          </p>
          {note.unsupported?.length > 0 && (
            <p className="mt-1 text-xs text-gray-600">
              Not searchable yet: {note.unsupported.join('; ')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
