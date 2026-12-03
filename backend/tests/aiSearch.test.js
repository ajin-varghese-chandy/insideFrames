'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  AiSearchError,
  buildMessages,
  coerceSearchMode,
  coerceTranscriptQuery,
  interpretQuery,
  parseAiResponse,
  sanitizeFilters,
} = require('../src/services/aiSearchService');

const CONTEXT = {
  videoIds: new Set(['video-1', 'video-2']),
  personIds: new Set(['person-1']),
};

test('sanitizeFilters maps model output onto whitelisted filters', () => {
  const filters = sanitizeFilters(
    {
      filters: {
        objectType: 'People',
        personId: 'person-1',
        videoIds: ['video-1', 'unknown-video'],
        dateRange: { start: '2026-12-02', end: '2026-12-01' },
        timeRange: { start: '9:05', end: '17:30' },
        shirtColor: 'Navy',
        pantColor: 'grey',
        vehicleColor: 'dark blue',
        hairColor: 'blonde',
        hairType: 'Curly',
        skinColor: 'olive',
        minConfidence: 1.7,
        cameraLocation: '  Front   gate ',
        injected: { $ne: null },
      },
    },
    CONTEXT
  );

  assert.deepEqual(filters, {
    objectType: 'person',
    personId: 'person-1',
    videoIds: ['video-1'],
    dateRange: {
      start: '2026-12-01T00:00:00.000Z',
      end: '2026-12-02T23:59:59.999Z',
    },
    timeRange: { start: '09:05', end: '17:30' },
    shirtColor: 'blue',
    pantColor: 'gray',
    vehicleColor: 'blue',
    hairColor: 'blonde',
    hairType: 'curly',
    skinColor: 'olive',
    minConfidence: 1,
    cameraLocation: 'Front gate',
  });
  assert.equal(filters.injected, undefined);
});

test('sanitizeFilters drops unknown ids, types, dates and cross-midnight ranges', () => {
  const filters = sanitizeFilters(
    {
      objectType: 'spaceship',
      personId: 'unknown-person',
      videoIds: ['unknown-video'],
      dateRange: { start: 'yesterday', end: '' },
      timeRange: { start: '22:00', end: '02:00' },
      shirtColor: 'teal',
      minConfidence: -1,
    },
    CONTEXT
  );

  assert.deepEqual(filters, {});
});

test('sanitizeFilters accepts attributes nested under an attributes object', () => {
  const filters = sanitizeFilters(
    { objectType: 'person', attributes: { shirtColor: 'Red', hairType: 'wavy' } },
    CONTEXT
  );

  assert.deepEqual(filters, { objectType: 'person', shirtColor: 'red', hairType: 'wavy' });
});

test('parseAiResponse unwraps fenced JSON and cleans unsupported notes', () => {
  const content = '```json\n' + JSON.stringify({
    filters: { objectType: 'car', vehicleColor: 'red' },
    summary: 'Red cars',
    unsupported: ['exact model of car', 42, '  license plate  '],
  }) + '\n```';

  const result = parseAiResponse(content, CONTEXT);

  assert.deepEqual(result.filters, { objectType: 'car', vehicleColor: 'red' });
  assert.equal(result.summary, 'Red cars');
  assert.deepEqual(result.unsupported, ['exact model of car', 'license plate']);
});

test('coerceTranscriptQuery strips quotes, filler and empty terms', () => {
  assert.equal(coerceTranscriptQuery('  "good   morning"  '), 'good morning');
  assert.equal(coerceTranscriptQuery('search for the delivery'), 'the delivery');
  assert.equal(coerceTranscriptQuery('   '), '');
  assert.equal(coerceTranscriptQuery('a'), '');
  assert.equal(coerceTranscriptQuery(null), '');
});

test('coerceSearchMode keeps the requested mode only when it has data', () => {
  assert.equal(coerceSearchMode('visual', { hasFilters: true, hasTranscriptQuery: true }), 'visual');
  assert.equal(coerceSearchMode('both', { hasFilters: true, hasTranscriptQuery: true }), 'both');
  assert.equal(coerceSearchMode('transcript', { hasFilters: true, hasTranscriptQuery: true }), 'transcript');
  // A mode with nothing behind it falls back to the index that can answer.
  assert.equal(coerceSearchMode('transcript', { hasFilters: true, hasTranscriptQuery: false }), 'visual');
  assert.equal(coerceSearchMode('visual', { hasFilters: false, hasTranscriptQuery: true }), 'transcript');
  assert.equal(coerceSearchMode('both', { hasFilters: false, hasTranscriptQuery: true }), 'transcript');
  assert.equal(coerceSearchMode(undefined, { hasFilters: true, hasTranscriptQuery: true }), 'both');
  assert.equal(coerceSearchMode(undefined, { hasFilters: false, hasTranscriptQuery: true }), 'transcript');
  assert.equal(coerceSearchMode(undefined, { hasFilters: true, hasTranscriptQuery: false }), 'visual');
});

test('parseAiResponse extracts the transcript term and search mode', () => {
  const result = parseAiResponse(
    JSON.stringify({
      filters: { videoIds: ['video-1'] },
      transcriptQuery: '  "delivery arrived" ',
      searchMode: 'BOTH',
      summary: 'Spoken mentions of the delivery',
    }),
    CONTEXT
  );

  assert.deepEqual(result.filters, { videoIds: ['video-1'] });
  assert.equal(result.transcriptQuery, 'delivery arrived');
  assert.equal(result.searchMode, 'both');
});

test('parseAiResponse derives a transcript-only mode from the fields', () => {
  const result = parseAiResponse(
    JSON.stringify({ filters: {}, transcriptQuery: 'welcome back' }),
    CONTEXT
  );

  assert.equal(result.searchMode, 'transcript');
});

test('parseAiResponse rejects an unreadable model response', () => {
  assert.throws(
    () => parseAiResponse('I could not do that.', CONTEXT),
    (err) => err instanceof AiSearchError && err.statusCode === 502
  );
});

test('buildMessages includes the query, today and the available ids', () => {
  const messages = buildMessages({
    query: 'red shirt at the front gate',
    videos: [
      {
        _id: 'video-1',
        originalName: 'gate.mp4',
        cameraName: 'CAM-01',
        location: 'Front gate',
        recordingDate: new Date('2026-11-30T00:00:00.000Z'),
        hasTranscript: true,
      },
    ],
    people: [{ _id: 'person-1', name: 'Alex' }],
    transcripts: [
      {
        videoId: 'video-1',
        video: 'gate.mp4',
        language: 'en',
        excerpt: 'The delivery arrived at the front gate.',
      },
    ],
    now: new Date('2026-12-01T10:00:00.000Z'),
  });

  assert.equal(messages[0].role, 'system');
  assert.match(messages[0].content, /2026-12-01/);
  assert.match(messages[0].content, /"id":"video-1"/);
  assert.match(messages[0].content, /"id":"person-1"/);
  assert.match(messages[0].content, /"transcript":true/);
  assert.match(messages[0].content, /transcriptQuery/);
  assert.match(messages[0].content, /The delivery arrived at the front gate/);
  assert.match(messages[1].content, /red shirt at the front gate/);
});

test('buildMessages says when no transcripts are available', () => {
  const messages = buildMessages({ query: 'anything', videos: [], people: [] });
  assert.match(messages[0].content, /No speech transcripts are available/);
});

test('interpretQuery calls the OpenAI-compatible endpoint and sanitises the result', async (t) => {
  const saved = {
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    GROQ_BASE_URL: process.env.GROQ_BASE_URL,
    GROQ_MODEL: process.env.GROQ_MODEL,
    GROQ_REASONING_EFFORT: process.env.GROQ_REASONING_EFFORT,
    fetch: global.fetch,
  };
  t.after(() => {
    process.env.GROQ_API_KEY = saved.GROQ_API_KEY ?? '';
    if (saved.GROQ_BASE_URL === undefined) delete process.env.GROQ_BASE_URL;
    else process.env.GROQ_BASE_URL = saved.GROQ_BASE_URL;
    if (saved.GROQ_MODEL === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = saved.GROQ_MODEL;
    if (saved.GROQ_REASONING_EFFORT === undefined) delete process.env.GROQ_REASONING_EFFORT;
    else process.env.GROQ_REASONING_EFFORT = saved.GROQ_REASONING_EFFORT;
    global.fetch = saved.fetch;
  });

  process.env.GROQ_API_KEY = 'test-key';
  process.env.GROQ_BASE_URL = 'https://api.groq.com/openai/v1/';
  process.env.GROQ_MODEL = 'qwen/qwen3.8-27b';
  delete process.env.GROQ_REASONING_EFFORT;

  let captured;
  global.fetch = async (url, init) => {
    captured = { url, body: JSON.parse(init.body), headers: init.headers };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              filters: { objectType: 'person', shirtColor: 'red', videoIds: ['video-1', 'other'] },
              summary: 'People in red shirts in the gate video',
              unsupported: [],
            }),
          },
        }],
      }),
    };
  };

  const result = await interpretQuery({
    query: 'red shirt in the gate video',
    videos: [{ _id: 'video-1', originalName: 'gate.mp4' }],
    people: [],
    now: new Date('2026-12-01T10:00:00.000Z'),
  });

  assert.equal(captured.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(captured.headers.Authorization, 'Bearer test-key');
  assert.equal(captured.body.model, 'qwen/qwen3.8-27b');
  assert.equal(captured.body.stream, false);
  assert.deepEqual(captured.body.response_format, { type: 'json_object' });
  assert.deepEqual(result.filters, {
    objectType: 'person',
    videoIds: ['video-1'],
    shirtColor: 'red',
  });
  assert.equal(result.summary, 'People in red shirts in the gate video');
  assert.equal(result.transcriptQuery, '');
  assert.equal(result.searchMode, 'visual');
  assert.equal(result.model, 'qwen/qwen3.8-27b');
});

test('interpretQuery reports missing configuration', async (t) => {
  const savedKey = process.env.GROQ_API_KEY;
  t.after(() => {
    process.env.GROQ_API_KEY = savedKey ?? '';
  });
  process.env.GROQ_API_KEY = '';

  await assert.rejects(
    interpretQuery({ query: 'anything', videos: [], people: [] }),
    (err) => err instanceof AiSearchError && err.statusCode === 503
  );
});
