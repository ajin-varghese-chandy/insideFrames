'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Video = require('../src/models/Video');
const Job = require('../src/models/Job');
const Detection = require('../src/models/Detection');
const SearchHistory = require('../src/models/SearchHistory');
const Clip = require('../src/models/Clip');
const Person = require('../src/models/Person');
const FaceSample = require('../src/models/FaceSample');
const Transcript = require('../src/models/Transcript');

const videoController = require('../src/controllers/videoController');
const processingController = require('../src/controllers/processingController');
const searchController = require('../src/controllers/searchController');
const incidentController = require('../src/controllers/incidentController');
const faceController = require('../src/controllers/faceController');

function mockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send() {
      return this;
    },
  };
  return res;
}

function makeChain(result) {
  return {
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
    select() { return this; },
    populate() { return this; },
    lean() { return Promise.resolve(result); },
  };
}

test('videoController.updateVideo rejects empty name and updates metadata', async (t) => {
  const origFindOneAndUpdate = Video.findOneAndUpdate;
  t.after(() => { Video.findOneAndUpdate = origFindOneAndUpdate; });

  const userId = new mongoose.Types.ObjectId().toString();
  const videoId = new mongoose.Types.ObjectId().toString();

  {
    const req = { params: { id: videoId }, user: { id: userId }, body: { name: '   ' } };
    const res = mockRes();
    await videoController.updateVideo(req, res, (e) => { throw e; });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
  }

  {
    let capturedSet;
    Video.findOneAndUpdate = (query, update) => {
      capturedSet = update.$set;
      return makeChain({ _id: videoId, ...capturedSet });
    };
    const req = {
      params: { id: videoId },
      user: { id: userId },
      body: {
        name: 'Front Entrance',
        location: 'Lobby',
        cameraName: 'CAM-01',
        recordingDate: '2026-11-01',
      },
    };
    const res = mockRes();
    await videoController.updateVideo(req, res, (e) => { throw e; });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(capturedSet.originalName, 'Front Entrance');
    assert.equal(capturedSet.location, 'Lobby');
    assert.equal(capturedSet.cameraName, 'CAM-01');
    assert.ok(capturedSet.recordingDate instanceof Date);
  }
});

test('videoController.listVideos returns library-wide counts and applies q/status filter', async (t) => {
  const origFind = Video.find;
  const origCount = Video.countDocuments;
  const origAgg = Video.aggregate;
  t.after(() => {
    Video.find = origFind;
    Video.countDocuments = origCount;
    Video.aggregate = origAgg;
  });

  let capturedFilter;
  Video.find = (f) => {
    capturedFilter = f;
    return makeChain([{ _id: 'v1', originalName: 'Gate A' }]);
  };
  Video.countDocuments = async () => 1;
  Video.aggregate = async () => [
    { _id: 'completed', count: 7 },
    { _id: 'processing', count: 2 },
    { _id: 'failed', count: 1 },
  ];

  const req = {
    user: { id: new mongoose.Types.ObjectId().toString() },
    query: { status: 'completed', q: 'Gate' },
  };
  const res = mockRes();
  await videoController.listVideos(req, res, (e) => { throw e; });

  assert.equal(res.statusCode, 200);
  assert.equal(capturedFilter.processingStatus, 'completed');
  assert.ok(Array.isArray(capturedFilter.$or));
  assert.deepEqual(res.body.data.counts, {
    total: 10,
    pending: 0,
    queued: 0,
    processing: 2,
    completed: 7,
    failed: 1,
    cancelled: 0,
  });
});

test('processingController.claimJob handles GET without req.body', async (t) => {
  const origSecret = process.env.WORKER_SECRET;
  const origFindOneAndUpdate = Job.findOneAndUpdate;
  t.after(() => {
    process.env.WORKER_SECRET = origSecret;
    Job.findOneAndUpdate = origFindOneAndUpdate;
  });

  process.env.WORKER_SECRET = 'test-secret';
  Job.findOneAndUpdate = async () => null;

  const req = { headers: { 'x-worker-secret': 'test-secret' } }; // req.body is undefined
  const res = mockRes();
  await processingController.claimJob(req, res, (e) => { throw e; });
  assert.equal(res.statusCode, 204);
});

test('processingController.listJobs filters by videoId and returns counts', async (t) => {
  const origFind = Job.find;
  const origCount = Job.countDocuments;
  const origAgg = Job.aggregate;
  t.after(() => {
    Job.find = origFind;
    Job.countDocuments = origCount;
    Job.aggregate = origAgg;
  });

  const videoId = new mongoose.Types.ObjectId().toString();
  let capturedFilter;
  Job.find = (f) => {
    capturedFilter = f;
    return makeChain([]);
  };
  Job.countDocuments = async () => 0;
  Job.aggregate = async () => [{ _id: 'completed', count: 3 }];

  const req = {
    user: { id: new mongoose.Types.ObjectId().toString() },
    query: { videoId },
  };
  const res = mockRes();
  await processingController.listJobs(req, res, (e) => { throw e; });

  assert.equal(res.statusCode, 200);
  assert.equal(capturedFilter.videoId, videoId);
  assert.equal(res.body.data.counts.completed, 3);
  assert.equal(res.body.data.counts.total, 3);
});

test('processingController.createJob keeps only valid COCO object classes', async (t) => {
  const origVideoFindOne = Video.findOne;
  const origJobFindOne = Job.findOne;
  const origJobCreate = Job.create;
  const origVideoUpdate = Video.findByIdAndUpdate;
  t.after(() => {
    Video.findOne = origVideoFindOne;
    Job.findOne = origJobFindOne;
    Job.create = origJobCreate;
    Video.findByIdAndUpdate = origVideoUpdate;
  });

  const videoId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId().toString();
  Video.findOne = async () => ({ _id: videoId });
  Job.findOne = async () => null;
  Video.findByIdAndUpdate = async () => ({});

  let createdDoc;
  Job.create = async (doc) => {
    createdDoc = doc;
    return { _id: new mongoose.Types.ObjectId(), ...doc };
  };

  const req = {
    params: { id: videoId.toString() },
    user: { id: userId },
    body: { frameInterval: 1.5, objectClasses: ['Person', 'dog', 'spaceship', 'person'] },
  };
  const res = mockRes();
  await processingController.createJob(req, res, (e) => { throw e; });

  assert.equal(res.statusCode, 201);
  assert.equal(createdDoc.settings.frameInterval, 1.5);
  assert.deepEqual(createdDoc.settings.objectClasses, ['person', 'dog']);
});

test('processingController.retryJob resets Person status for face_enroll jobs', async (t) => {
  const origFindOne = Job.findOne;
  const origCreate = Job.create;
  const origPersonUpdate = Person.updateOne;
  t.after(() => {
    Job.findOne = origFindOne;
    Job.create = origCreate;
    Person.updateOne = origPersonUpdate;
  });

  const personId = new mongoose.Types.ObjectId();
  Job.findOne = async () => ({
    _id: new mongoose.Types.ObjectId(),
    kind: 'face_enroll',
    personId,
    payload: { imagePath: '/tmp/a.jpg', personId },
    userId: new mongoose.Types.ObjectId(),
    status: 'failed',
    settings: {},
  });
  Job.create = async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc });

  let personUpdateCall;
  Person.updateOne = async (filter, update) => {
    personUpdateCall = { filter, update };
    return { modifiedCount: 1 };
  };

  const req = { params: { id: 'j1' }, user: { id: new mongoose.Types.ObjectId().toString() } };
  const res = mockRes();
  await processingController.retryJob(req, res, (e) => { throw e; });

  assert.equal(res.statusCode, 201);
  assert.equal(personUpdateCall.filter._id, personId);
  assert.equal(personUpdateCall.update.$set.status, 'pending');
  assert.equal(personUpdateCall.update.$set.error, null);
});

test('searchController.search supports personId and animal legacy alias + history deletion', async (t) => {
  const origVideoFind = Video.find;
  const origDetAgg = Detection.aggregate;
  const origHistCreate = SearchHistory.create;
  const origHistDeleteOne = SearchHistory.findOneAndDelete;
  t.after(() => {
    Video.find = origVideoFind;
    Detection.aggregate = origDetAgg;
    SearchHistory.create = origHistCreate;
    SearchHistory.findOneAndDelete = origHistDeleteOne;
  });

  const personId = new mongoose.Types.ObjectId().toString();
  const videoId = new mongoose.Types.ObjectId();
  Video.find = () => makeChain([{ _id: videoId }]);

  let capturedPipeline;
  Detection.aggregate = async (pipeline) => {
    capturedPipeline = pipeline;
    return [{ data: [], total: [] }];
  };
  SearchHistory.create = async () => ({});

  const req = {
    user: { id: new mongoose.Types.ObjectId().toString() },
    query: {},
    body: { objectType: 'animal', personId },
  };
  const res = mockRes();
  await searchController.search(req, res, (e) => { throw e; });

  assert.equal(res.statusCode, 200);
  const matchStage = capturedPipeline[0].$match;
  assert.deepEqual(matchStage.objectType, {
    $in: ['animal', 'bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe'],
  });
  assert.equal(String(matchStage['face.personId']), personId);

  const vehicleRes = mockRes();
  await searchController.search(
    { ...req, body: { objectType: 'vehicle' } },
    vehicleRes,
    (e) => { throw e; }
  );
  assert.equal(vehicleRes.statusCode, 200);
  assert.deepEqual(capturedPipeline[0].$match.objectType, {
    $in: ['car', 'motorcycle', 'truck', 'bus', 'bicycle', 'train', 'airplane', 'boat'],
  });

  SearchHistory.findOneAndDelete = async () => null;
  const delRes = mockRes();
  await searchController.deleteSearchHistoryItem(
    { params: { id: 'missing' }, user: { id: req.user.id } },
    delRes,
    (e) => { throw e; }
  );
  assert.equal(delRes.statusCode, 404);
});

test('searchController.searchTranscript matches every term and saves transcript history', async (t) => {
  const origVideoFind = Video.find;
  const origAgg = Transcript.aggregate;
  const origHistCreate = SearchHistory.create;
  t.after(() => {
    Video.find = origVideoFind;
    Transcript.aggregate = origAgg;
    SearchHistory.create = origHistCreate;
  });

  const userId = new mongoose.Types.ObjectId().toString();
  const videoId = new mongoose.Types.ObjectId();

  Video.find = () => makeChain([{ _id: videoId }]);

  let capturedPipeline;
  Transcript.aggregate = async (pipeline) => {
    capturedPipeline = pipeline;
    return [{
      data: [{
        _id: new mongoose.Types.ObjectId(),
        videoId,
        segmentId: 2,
        start: 4.5,
        end: 7,
        text: 'Welcome back everyone',
        video: { _id: videoId, originalName: 'gate.mp4' },
      }],
      total: [{ count: 1 }],
    }];
  };

  let capturedHistory;
  SearchHistory.create = async (doc) => {
    capturedHistory = doc;
    return {};
  };

  const req = {
    user: { id: userId },
    query: {},
    body: { query: 'welcome back', videoIds: [videoId.toString()] },
  };
  const res = mockRes();
  await searchController.searchTranscript(req, res, (e) => { throw e; });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.results[0].text, 'Welcome back everyone');
  assert.equal(res.body.data.pagination.total, 1);

  const firstMatch = capturedPipeline[0].$match;
  assert.equal(String(firstMatch.videoId.$in[0]), videoId.toString());
  assert.equal(firstMatch.$and.length, 2);
  assert.equal(capturedHistory.source, 'transcript');
  assert.equal(capturedHistory.query.transcript, 'welcome back');
});

test('searchController.searchTranscript attributes AI searches and can stay silent', async (t) => {
  const origVideoFind = Video.find;
  const origAgg = Transcript.aggregate;
  const origHistCreate = SearchHistory.create;
  t.after(() => {
    Video.find = origVideoFind;
    Transcript.aggregate = origAgg;
    SearchHistory.create = origHistCreate;
  });

  const userId = new mongoose.Types.ObjectId().toString();
  const videoId = new mongoose.Types.ObjectId();

  Video.find = () => makeChain([{ _id: videoId }]);
  Transcript.aggregate = async () => [{ data: [], total: [] }];

  let historyWrites = 0;
  let capturedHistory;
  SearchHistory.create = async (doc) => {
    historyWrites += 1;
    capturedHistory = doc;
    return {};
  };

  // Combined visual + transcript turn: the visual search already saved history.
  await searchController.searchTranscript(
    {
      user: { id: userId },
      query: {},
      body: { query: 'delivery', prompt: 'who talked about the delivery?', source: 'ai', saveHistory: false },
    },
    mockRes(),
    (e) => { throw e; }
  );
  assert.equal(historyWrites, 0);

  // Transcript-only AI turn: it records the prompt as an AI search.
  await searchController.searchTranscript(
    {
      user: { id: userId },
      query: {},
      body: { query: 'delivery', prompt: 'who talked about the delivery?', source: 'ai' },
    },
    mockRes(),
    (e) => { throw e; }
  );
  assert.equal(historyWrites, 1);
  assert.equal(capturedHistory.source, 'ai');
  assert.equal(capturedHistory.query.transcript, 'delivery');
  assert.equal(capturedHistory.prompt, 'who talked about the delivery?');
});

test('searchController.searchTranscript rejects an empty query', async () => {
  const res = mockRes();
  await searchController.searchTranscript(
    { user: { id: new mongoose.Types.ObjectId().toString() }, query: {}, body: { query: '  ' } },
    res,
    (e) => { throw e; }
  );
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
});

test('incidentController.updateClip renames clip and validates empty title', async (t) => {
  const origFindOneAndUpdate = Clip.findOneAndUpdate;
  t.after(() => { Clip.findOneAndUpdate = origFindOneAndUpdate; });

  const userId = new mongoose.Types.ObjectId().toString();
  const clipId = new mongoose.Types.ObjectId().toString();

  {
    const res = mockRes();
    await incidentController.updateClip(
      { params: { id: clipId }, user: { id: userId }, body: { title: '  ' } },
      res,
      (e) => { throw e; }
    );
    assert.equal(res.statusCode, 400);
  }

  {
    Clip.findOneAndUpdate = () => makeChain({ _id: clipId, title: 'Gate Entry' });
    const res = mockRes();
    await incidentController.updateClip(
      { params: { id: clipId }, user: { id: userId }, body: { title: 'Gate Entry' } },
      res,
      (e) => { throw e; }
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.clip.title, 'Gate Entry');
  }
});

test('faceController.listAppearances attaches fallbackThumbnailPath when face crop is missing on disk', async (t) => {
  const origSampleFind = FaceSample.find;
  const origSampleCount = FaceSample.countDocuments;
  const origDetFind = Detection.find;
  t.after(() => {
    FaceSample.find = origSampleFind;
    FaceSample.countDocuments = origSampleCount;
    Detection.find = origDetFind;
  });

  const userId = new mongoose.Types.ObjectId().toString();
  const videoId = new mongoose.Types.ObjectId();

  FaceSample.find = () =>
    makeChain([
      {
        _id: new mongoose.Types.ObjectId(),
        userId,
        videoId: { _id: videoId, originalName: 'cam1.mp4' },
        trackId: '7',
        timestamp: 12,
        thumbnailPath: '../backend/uploads/faces/samples/nonexistent_job_dir/7_000001.jpg',
      },
    ]);
  FaceSample.countDocuments = async () => 1;
  Detection.find = () =>
    makeChain([
      {
        videoId,
        trackId: '7',
        timestamp: 10,
        thumbnailPath: '../backend/uploads/thumbnails/job_dir/frame_10.jpg',
      },
    ]);

  const req = { user: { id: userId }, query: { page: '1', limit: '24' } };
  const res = mockRes();
  await faceController.listAppearances(req, res, (e) => { throw e; });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.samples.length, 1);
  assert.equal(
    res.body.data.samples[0].fallbackThumbnailPath,
    '../backend/uploads/thumbnails/job_dir/frame_10.jpg'
  );
});
