import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Bot,
  Copy,
  History,
  LayoutGrid,
  List,
  MessageSquarePlus,
  Pencil,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { facesApi } from '../api/faces';
import { searchApi } from '../api/search';
import SearchResultCard from '../components/search/SearchResultCard';
import TranscriptResultCard from '../components/search/TranscriptResultCard';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import PageHeader from '../components/layout/PageHeader';
import { describeSearchPayload } from '../utils/searchFilters';

const STORAGE_KEY = 'aiSearchConversations.v1';
const RESULTS_PER_PAGE = 12;
const TRANSCRIPT_RESULTS_PER_PAGE = 10;

const EXAMPLES = [
  'A person in a red shirt on the main stage yesterday',
  'What did anyone say about the delivery?',
  'A car parked near the entrance in the evening',
];

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function loadConversations() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveConversations(convos) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(convos));
  } catch {
    // Ignore storage failures (private mode, quota, etc.).
  }
}

function formatTokens(usage) {
  if (!usage) return null;
  const prompt = usage.prompt_tokens ?? usage.promptTokens ?? 0;
  const completion = usage.completion_tokens ?? usage.completionTokens ?? 0;
  const total = usage.total_tokens ?? usage.totalTokens ?? prompt + completion;
  return { prompt, completion, total };
}

export default function AiSearchPage() {
  const [conversations, setConversations] = useState(() => loadConversations());
  const [activeId, setActiveId] = useState(() => {
    const stored = loadConversations();
    return stored[0]?.id ?? null;
  });
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [view, setView] = useState('grid');
  const [historyFilter, setHistoryFilter] = useState('');
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [initialized, setInitialized] = useState(false);

  const scrollRef = useRef(null);
  const renameInputRef = useRef(null);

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

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );
  const messages = useMemo(() => activeConversation?.messages ?? [], [activeConversation]);

  const totalTokens = useMemo(
    () =>
      messages.reduce((sum, m) => {
        const t = formatTokens(m.tokenUsage);
        return sum + (t?.total ?? 0);
      }, 0),
    [messages]
  );

  // Persist conversations whenever they change.
  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  // Make sure there is always an active conversation.
  useEffect(() => {
    if (conversations.length === 0) {
      createConversation();
    } else if (!activeId || !conversations.some((c) => c.id === activeId)) {
      setActiveId(conversations[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations.length, activeId]);

  // Import backend history once on first load when there is nothing stored.
  useEffect(() => {
    if (initialized) return;
    if (conversations.length > 0) {
      setInitialized(true);
      return;
    }
    let cancelled = false;
    searchApi
      .getSearchHistory(1, 50)
      .then((data) => {
        if (cancelled) return;
        const items = (data?.history ?? [])
          .filter((item) => item.prompt && item.source !== 'transcript')
          .slice()
          .reverse();
        if (!items.length) {
          createConversation();
          setInitialized(true);
          return;
        }
        const msgs = items.flatMap((item) => [
          {
            id: makeId(),
            role: 'user',
            content: item.prompt,
            createdAt: item.createdAt,
          },
          {
            id: makeId(),
            role: 'assistant',
            content: item.summary || 'Interpreted your request into search filters.',
            filters: item.query,
            unsupported: item.unsupported || [],
            results: null,
            total: item.resultCount ?? 0,
            restored: true,
            tokenUsage: item.tokenUsage,
            createdAt: item.createdAt,
          },
        ]);
        const convo = {
          id: makeId(),
          title: items[0].prompt.slice(0, 48) || 'Imported history',
          messages: msgs,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        setConversations([convo]);
        setActiveId(convo.id);
        setInitialized(true);
      })
      .catch(() => {
        if (!cancelled) {
          createConversation();
          setInitialized(true);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialized, conversations.length]);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, activeId]);

  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  const createConversation = useCallback(() => {
    const id = makeId();
    const convo = {
      id,
      title: 'New chat',
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setConversations((prev) => [convo, ...prev]);
    setActiveId(id);
    setInput('');
  }, []);

  const deleteConversation = useCallback(
    (id) => {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeId === id) {
        const remaining = conversations.filter((c) => c.id !== id);
        setActiveId(remaining[0]?.id ?? null);
      }
    },
    [activeId, conversations]
  );

  const renameConversation = useCallback((id, title) => {
    const trimmed = title.trim();
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, title: trimmed || c.title, updatedAt: Date.now() } : c
      )
    );
    setRenamingId(null);
  }, []);

  const setMessages = useCallback(
    (updater) => {
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== activeId) return c;
          const nextMessages =
            typeof updater === 'function' ? updater(c.messages || []) : updater;
          // Auto-title from first user prompt if still default.
          let title = c.title;
          if (
            (!title || title === 'New chat') &&
            nextMessages.length > 0
          ) {
            const firstUser = nextMessages.find((m) => m.role === 'user');
            if (firstUser) title = firstUser.content.slice(0, 48);
          }
          return { ...c, messages: nextMessages, title, updatedAt: Date.now() };
        })
      );
    },
    [activeId]
  );

  const send = async (rawText) => {
    const text = (rawText ?? input).trim();
    if (!text || isSending || !activeId) return;

    const userMsg = {
      id: makeId(),
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    const loadingMsg = {
      id: makeId(),
      role: 'assistant',
      content: '',
      loading: true,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, loadingMsg]);
    setInput('');
    setIsSending(true);

    try {
      const ai = await searchApi.aiSearch(text);
      const filters = ai?.filters ?? {};
      const transcriptQuery = String(ai?.transcriptQuery ?? '').trim();

      // The model says which index the request needs. Fall back to whichever
      // parts it actually filled in, so a partial answer still searches.
      const hasFilters = Object.keys(filters).length > 0;
      const mode = ai?.searchMode
        || (transcriptQuery && hasFilters
          ? 'both'
          : transcriptQuery
          ? 'transcript'
          : 'visual');
      const wantTranscript = Boolean(transcriptQuery) && mode !== 'visual';
      const wantVisual = mode !== 'transcript' || !transcriptQuery;

      // The transcript index is scoped by the same video/date/location filters
      // as the visual search, so both halves of the answer cover the same set.
      const transcriptScope = {
        videoIds: filters.videoIds,
        dateRange: filters.dateRange,
        cameraLocation: filters.cameraLocation,
      };

      const [searchResult, transcriptResult] = await Promise.all([
        wantVisual
          ? searchApi.search(
              {
                ...filters,
                transcript: transcriptQuery || undefined,
                prompt: text,
                source: 'ai',
                summary: ai?.summary,
                unsupported: ai?.unsupported,
                tokenUsage: ai?.usage,
              },
              1,
              RESULTS_PER_PAGE
            )
          : Promise.resolve(null),
        wantTranscript
          ? searchApi.searchTranscript(
              {
                query: transcriptQuery,
                ...transcriptScope,
                prompt: text,
                source: 'ai',
                summary: ai?.summary,
                unsupported: ai?.unsupported,
                tokenUsage: ai?.usage,
                // The visual call above already records this turn in history.
                saveHistory: !wantVisual,
              },
              1,
              TRANSCRIPT_RESULTS_PER_PAGE
            )
          : Promise.resolve(null),
      ]);

      const tokenUsage = formatTokens(ai?.usage);

      setMessages((prev) =>
        prev.map((m) =>
          m.id === loadingMsg.id
            ? {
                ...m,
                loading: false,
                content: ai?.summary || 'Here are the matching results.',
                filters,
                transcriptQuery,
                searchMode: wantTranscript && wantVisual ? 'both' : wantTranscript ? 'transcript' : 'visual',
                unsupported: ai?.unsupported || [],
                results: searchResult?.results ?? [],
                total: searchResult?.pagination?.total ?? 0,
                transcriptResults: transcriptResult?.results ?? [],
                transcriptTotal: transcriptResult?.pagination?.total ?? 0,
                model: ai?.model,
                tokenUsage,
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

  const copyMessage = (content) => {
    if (!content) return;
    navigator.clipboard?.writeText(content).catch(() => {});
  };

  const rerunMessage = (content) => {
    if (content) send(content);
  };

  const filteredConversations = useMemo(() => {
    const term = historyFilter.trim().toLowerCase();
    if (!term) return conversations;
    return conversations.filter((c) => {
      if (c.title?.toLowerCase().includes(term)) return true;
      return (c.messages || []).some((m) =>
        m.content?.toLowerCase().includes(term)
      );
    });
  }, [conversations, historyFilter]);

  const resultsGrid = view === 'list' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2';

  return (
    <div className="flex h-[calc(100vh-8rem)] min-h-[32rem] flex-col gap-4">
      <PageHeader
        title="AI search chat"
        breadcrumb="AI Search"
        description="Describe what you are looking for in plain language. AI search checks both what is visible and what was said. Conversations and token usage are saved in your browser."
      />

      <div className="flex min-h-0 flex-1 gap-4">
        {/* Conversation list */}
        <aside className="hidden w-72 shrink-0 flex-col gap-3 lg:flex">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={createConversation}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <MessageSquarePlus size={16} />
              New chat
            </button>
          </div>

          <input
            type="search"
            value={historyFilter}
            onChange={(e) => setHistoryFilter(e.target.value)}
            placeholder="Filter conversations…"
            className="min-h-9 w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />

          <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-gray-200 bg-white p-2 shadow-sm">
            <div className="mb-1 px-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
              History
            </div>
            <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
              {filteredConversations.length === 0 && (
                <li className="px-2 py-3 text-xs text-gray-500">
                  No conversations match.
                </li>
              )}
              {filteredConversations.map((c) => {
                const isActive = c.id === activeId;
                const isRenaming = renamingId === c.id;
                const msgCount = (c.messages || []).filter((m) => m.role === 'user').length;
                return (
                  <li key={c.id}>
                    {isRenaming ? (
                      <div className="flex items-center gap-1">
                        <input
                          ref={renameInputRef}
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onBlur={() => renameConversation(c.id, renameValue)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') renameConversation(c.id, renameValue);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          className="min-h-8 flex-1 rounded border border-blue-400 px-2 text-xs focus:outline-none"
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveId(c.id)}
                        className={`group flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs ${
                          isActive
                            ? 'bg-blue-50 text-blue-800'
                            : 'text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        <Bot size={14} className="shrink-0 text-gray-400" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{c.title}</span>
                          <span className="block text-[10px] text-gray-500">
                            {msgCount} prompt{msgCount === 1 ? '' : 's'}
                          </span>
                        </span>
                        <span className="hidden items-center gap-0.5 group-hover:flex">
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingId(c.id);
                              setRenameValue(c.title);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.stopPropagation();
                                setRenamingId(c.id);
                                setRenameValue(c.title);
                              }
                            }}
                            className="rounded p-1 hover:bg-gray-200"
                            title="Rename"
                          >
                            <Pencil size={12} />
                          </span>
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteConversation(c.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.stopPropagation();
                                deleteConversation(c.id);
                              }
                            }}
                            className="rounded p-1 hover:bg-red-100 hover:text-red-600"
                            title="Delete"
                          >
                            <Trash2 size={12} />
                          </span>
                        </span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-900">View</h2>
              <span className="text-[10px] text-gray-500">
                {totalTokens.toLocaleString()} tokens
              </span>
            </div>
            <div role="group" aria-label="Results layout" className="flex gap-1 rounded-lg border border-gray-200 bg-white p-1">
              {[
                { value: 'grid', label: 'Grid', Icon: LayoutGrid },
                { value: 'list', label: 'List', Icon: List },
              ].map(({ value, label, Icon }) => (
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
        </aside>

        {/* Chat */}
        <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            {messages.length === 0 && (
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
                      <div className="group max-w-[85%] rounded-2xl rounded-br-sm bg-blue-600 px-4 py-2.5 text-sm text-white shadow-sm">
                        <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                        <div className="mt-1 flex items-center justify-end gap-2 text-[10px] text-blue-100 opacity-0 transition-opacity group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => copyMessage(msg.content)}
                            className="hover:text-white"
                            title="Copy"
                          >
                            <Copy size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => rerunMessage(msg.content)}
                            className="hover:text-white"
                            title="Rerun"
                          >
                            <Sparkles size={12} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                }

                const chips = describeSearchPayload(
                  msg.transcriptQuery
                    ? { ...msg.filters, transcript: msg.transcriptQuery }
                    : msg.filters,
                  peopleById
                );
                const tokens = formatTokens(msg.tokenUsage);
                return (
                  <div key={msg.id} className="flex justify-start">
                    <div className="max-w-[95%] space-y-3 rounded-2xl rounded-bl-sm border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-800 shadow-sm">
                      <div className="flex items-start gap-2">
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white">
                          <Sparkles size={14} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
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
                                  <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                                    Visual matches · {msg.total}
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
                              {!msg.restored && msg.transcriptResults && msg.transcriptResults.length > 0 && (
                                <>
                                  <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                                    Spoken matches · {msg.transcriptTotal}
                                  </p>
                                  <div className="mt-2 space-y-3">
                                    {msg.transcriptResults.map((result, index) => (
                                      <TranscriptResultCard
                                        key={`${result._id}-${result.segmentId}-${index}`}
                                        result={result}
                                        query={msg.transcriptQuery}
                                      />
                                    ))}
                                  </div>
                                </>
                              )}
                              {!msg.restored
                                && msg.searchMode !== 'transcript'
                                && msg.results
                                && msg.results.length === 0
                                && msg.filters
                                && Object.keys(msg.filters).length > 0 && (
                                  <p className="mt-2 text-xs text-gray-600">0 visual matches.</p>
                                )}
                              {!msg.restored
                                && msg.searchMode !== 'visual'
                                && msg.transcriptQuery
                                && msg.transcriptResults
                                && msg.transcriptResults.length === 0 && (
                                  <p className="mt-2 text-xs text-gray-600">
                                    0 spoken matches for “{msg.transcriptQuery}”.
                                  </p>
                                )}
                              <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px] text-gray-500">
                                {msg.model && <span>Model: {msg.model}</span>}
                                {tokens && (
                                  <span>
                                    Tokens: {tokens.prompt} prompt · {tokens.completion} completion · {tokens.total} total
                                  </span>
                                )}
                                {msg.createdAt && (
                                  <span>
                                    {new Date(msg.createdAt).toLocaleString()}
                                  </span>
                                )}
                              </div>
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
          <form onSubmit={handleSubmit} className="border-t border-gray-200 bg-white p-3 sm:p-4">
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
                onClick={() => {
                  if (!activeConversation) return;
                  setMessages([]);
                }}
                className="ml-auto inline-flex items-center gap-1 text-xs text-gray-500 hover:text-red-600"
              >
                <Trash2 size={12} />
                Clear chat
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Mobile conversation switcher */}
      <div className="lg:hidden">
        <details className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-gray-700">
            <History size={16} />
            Conversations ({conversations.length})
          </summary>
          <div className="mt-3 space-y-2">
            <button
              type="button"
              onClick={createConversation}
              className="w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              New chat
            </button>
            <ul className="max-h-48 space-y-1 overflow-y-auto">
              {conversations.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setActiveId(c.id)}
                    className={`w-full truncate rounded-lg px-2 py-2 text-left text-xs ${
                      c.id === activeId ? 'bg-blue-50 text-blue-800' : 'hover:bg-gray-50'
                    }`}
                  >
                    {c.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </details>
      </div>
    </div>
  );
}
