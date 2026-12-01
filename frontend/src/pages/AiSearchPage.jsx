import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Bot,
  History,
  LayoutGrid,
  List,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { facesApi } from '../api/faces';
import { searchApi } from '../api/search';
import SearchResultCard from '../components/search/SearchResultCard';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import PageHeader from '../components/layout/PageHeader';
import {
  describeSearchPayload,
} from '../utils/searchFilters';

const RESULTS_PER_PAGE = 12;

const EXAMPLES = [
  'A person in a red shirt on the main stage yesterday',
  'Any dog in the last 3 days',
  'A car parked near the entrance in the evening',
];

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function AiSearchPage() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [view, setView] = useState('grid');
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const scrollRef = useRef(null);

  const { data: peopleData } = useQuery({
    queryKey: ['faces', 'people', 'ready'],
    queryFn: () => facesApi.listPeople({ status: 'ready' }),
    staleTime: 60_000,
  });
  const people = useMemo(() => peopleData?.people ?? [], [peopleData]);
  const peopleById = useMemo(
    () => Object.fromEntries(people.map((p) => [p._id, p.name])),
    [people]
  );

  // Load prior AI searches as a conversation on first mount.
  useEffect(() => {
    let cancelled = false;
    searchApi
      .getSearchHistory(1, 50)
      .then((data) => {
        if (cancelled) return;
        const items = (data?.history ?? [])
          .filter((item) => item.prompt)
          .slice()
          .reverse();
        const restored = [];
        items.forEach((item) => {
          restored.push({
            id: `user-${item._id}`,
            role: 'user',
            content: item.prompt,
          });
          restored.push({
            id: `assistant-${item._id}`,
            role: 'assistant',
            content: item.summary || 'Interpreted your request into search filters.',
            filters: item.query,
            unsupported: item.unsupported || [],
            results: null,
            total: item.resultCount ?? 0,
            restored: true,
          });
        });
        setMessages(restored);
        setHistoryLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setHistoryLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages]);

  const send = async (rawText) => {
    const text = (rawText ?? input).trim();
    if (!text || isSending) return;

    const userMsg = { id: makeId(), role: 'user', content: text };
    const loadingMsg = { id: makeId(), role: 'assistant', content: '', loading: true };

    setMessages((prev) => [...prev, userMsg, loadingMsg]);
    setInput('');
    setIsSending(true);

    try {
      const ai = await searchApi.aiSearch(text);
      const filters = ai?.filters ?? {};
      const searchResult = await searchApi.search(
        {
          ...filters,
          prompt: text,
          source: 'ai',
          summary: ai?.summary,
          unsupported: ai?.unsupported,
        },
        1,
        RESULTS_PER_PAGE
      );

      setMessages((prev) =>
        prev.map((m) =>
          m.id === loadingMsg.id
            ? {
                ...m,
                loading: false,
                content: ai?.summary || 'Here are the matching detections.',
                filters,
                unsupported: ai?.unsupported || [],
                results: searchResult?.results ?? [],
                total: searchResult?.pagination?.total ?? 0,
                model: ai?.model,
              }
            : m
        )
      );
    } catch (err) {
      const message =
        err?.response?.data?.message || err?.message || 'AI search failed. Please try again.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === loadingMsg.id
            ? { ...m, loading: false, error: message }
            : m
        )
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    send();
  };

  const clearConversation = () => {
    setMessages([]);
  };

  const resultsGrid = view === 'list' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2';

  return (
    <div className="flex h-[calc(100vh-8rem)] min-h-[32rem] flex-col gap-4">
      <PageHeader
        title="AI search chat"
        breadcrumb="AI Search"
        description="Describe what you are looking for in plain language. Your conversation and search history are kept here."
      />

      <div className="flex min-h-0 flex-1 gap-4">
        {/* Conversation */}
        <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            {!historyLoaded && messages.length === 0 && (
              <p className="text-sm text-gray-500">Loading conversation…</p>
            )}

            {historyLoaded && messages.length === 0 && (
              <EmptyState
                icon={Bot}
                title="Start an AI search"
                description="Ask in plain language, e.g. “a person in a red shirt on the main stage yesterday”."
              />
            )}

            <div className="space-y-4">
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-blue-600 px-4 py-2.5 text-sm text-white shadow-sm">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                // assistant
                const chips = describeSearchPayload(msg.filters, peopleById);
                return (
                  <div key={msg.id} className="flex justify-start">
                    <div className="max-w-[95%] space-y-3 rounded-2xl rounded-bl-sm border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-800 shadow-sm">
                      <div className="flex items-start gap-2">
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white">
                          <Sparkles size={14} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          {msg.loading && (
                            <p className="text-gray-600">Understanding your request…</p>
                          )}
                          {msg.error && (
                            <p role="alert" className="flex items-start gap-2 text-red-700">
                              <AlertCircle size={16} className="mt-0.5 shrink-0" />
                              <span>{msg.error}</span>
                            </p>
                          )}
                          {!msg.loading && !msg.error && (
                            <>
                              <p className="font-medium text-gray-900">
                                {msg.content || 'Done.'}
                              </p>
                              {msg.unsupported?.length > 0 && (
                                <p className="mt-1 text-xs text-gray-600">
                                  Not searchable yet: {msg.unsupported.join('; ')}
                                </p>
                              )}
                              {msg.filters && (
                                <ul className="mt-2 flex flex-wrap gap-1.5">
                                  {chips.length ? (
                                    chips.map(({ key, label }) => (
                                      <li
                                        key={key}
                                        className="inline-flex max-w-full items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700"
                                      >
                                        {label}
                                      </li>
                                    ))
                                  ) : (
                                    <li className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                                      Any object · All videos
                                    </li>
                                  )}
                                </ul>
                              )}
                              {msg.restored && msg.total != null && (
                                <p className="mt-2 text-xs text-gray-500">
                                  {msg.total} match{msg.total === 1 ? '' : 'es'} saved in history.
                                </p>
                              )}
                              {!msg.restored && msg.results && msg.results.length > 0 && (
                                <>
                                  <p className="mt-2 text-xs text-gray-600">
                                    {msg.total} match{msg.total === 1 ? '' : 'es'}
                                  </p>
                                  <div className={`mt-2 grid gap-3 ${resultsGrid}`}>
                                    {msg.results.map((result, index) => (
                                      <SearchResultCard
                                        key={result._id ?? result.id ?? result.detection_id ?? index}
                                        result={result}
                                        layout={view}
                                      />
                                    ))}
                                  </div>
                                </>
                              )}
                              {!msg.restored && msg.results && msg.results.length === 0 && msg.filters && (
                                <p className="mt-2 text-xs text-gray-600">0 matches.</p>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-gray-200 bg-white p-3 sm:p-4"
          >
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="search"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Describe what you are looking for…"
                maxLength={500}
                disabled={isSending}
                className="min-h-11 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                autoComplete="off"
              />
              <Button
                type="submit"
                icon={Send}
                isLoading={isSending}
                disabled={!input.trim()}
                className="shrink-0"
              >
                {isSending ? 'Thinking…' : 'Send'}
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-gray-600">Try:</span>
              {EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => send(example)}
                  disabled={isSending}
                  className="max-w-full truncate rounded-full border border-blue-200 bg-white px-2.5 py-1 text-xs text-gray-700 hover:border-blue-300 hover:text-blue-700 disabled:opacity-60"
                >
                  {example}
                </button>
              ))}
              <button
                type="button"
                onClick={clearConversation}
                className="ml-auto inline-flex items-center gap-1 text-xs text-gray-500 hover:text-red-600"
              >
                <Trash2 size={12} />
                Clear view
              </button>
            </div>
          </form>
        </section>

        {/* Side panel: history + view toggle */}
        <aside className="hidden w-72 shrink-0 flex-col gap-3 lg:flex">
          <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-900">View</h2>
            </div>
            <div role="group" aria-label="Results layout" className="flex gap-1 rounded-lg border border-gray-200 bg-white p-1">
              {[{ value: 'grid', label: 'Grid', Icon: LayoutGrid }, { value: 'list', label: 'List', Icon: List }].map(({ value, label, Icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setView(value)}
                  aria-pressed={view === value}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-md p-2 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 ${
                    view === value ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <Icon size={14} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
            <div className="mb-2 flex items-center gap-2">
              <History size={16} className="text-gray-500" />
              <h2 className="text-sm font-semibold text-gray-900">Recent prompts</h2>
            </div>
            <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
              {messages
                .filter((m) => m.role === 'user')
                .slice(-12)
                .reverse()
                .map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => send(m.content)}
                      disabled={isSending}
                      className="w-full truncate rounded-lg border border-gray-200 px-2.5 py-2 text-left text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                      title={m.content}
                    >
                      {m.content}
                    </button>
                  </li>
                ))}
              {messages.filter((m) => m.role === 'user').length === 0 && (
                <li className="text-xs text-gray-500">Your prompts will appear here.</li>
              )}
            </ul>
            <Link to="/search" className="mt-2 text-xs font-medium text-blue-700 hover:underline">
              Open manual search →
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}