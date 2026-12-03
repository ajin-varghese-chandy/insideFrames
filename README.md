# insideFrames — Video Analysis System

Analyze any video with YOLO object detection, ByteTrack tracking, and visual search. Works for general footage — events, sports, home videos, film, wildlife, and security recordings alike.

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌──────────────────┐
│  React Frontend │────▶│  Node/Express   │────▶│    MongoDB       │
│  (port 3000)    │     │  (port 5000)    │     │  (port 27017)    │
└─────────────────┘     └────────┬────────┘     └────────▲─────────┘
                                 │                        │
                                 │ uploads/               │
                                 ▼                        │
                        ┌────────────────┐               │
                        │  Python Worker │───────────────┘
                        │  (FFmpeg+YOLO) │
                        └────────────────┘
```

| Service   | Stack                                      |
|-----------|--------------------------------------------|
| Frontend  | React 18, Tailwind CSS, React Query        |
| Backend   | Node.js 20, Express, Mongoose, JWT         |
| Worker    | Python 3.11, YOLOv8, OpenCV, ByteTrack     |
| Database  | MongoDB 7                                  |

## Quick start (local dev)

### One command (Windows)
Double-click `start-all.bat` (or run it from a terminal). It runs all three
services in a single console with a live status table — no extra windows.
Select a row with `↑/↓` (or `1`-`3`), then:

| Key | Action |
|-----|--------|
| `S` | Stop the selected service |
| `R` | Restart the selected service |
| `A` | Restart all three |
| `L` | Open the selected service's logs (scroll, `Esc` back) |
| `O` | Open the frontend in the browser |
| `Q` | Quit and stop everything |

The table shows each service's status, port, PID, uptime, last log line and
MongoDB connectivity.

### Prerequisites
- Node.js ≥ 18
- Python ≥ 3.10
- MongoDB running locally on port 27017
- FFmpeg on PATH

### 1. Backend
```bash
cd backend
cp .env.example .env      # edit secrets if needed
npm install
npm run dev               # starts on :5000
```

### 2. Frontend (already installed)
```bash
cd frontend
cp .env.example .env      # REACT_APP_API_URL=http://localhost:5000
npm start                 # starts on :3000
```

### 3. Worker
```bash
cd worker
cp .env.example .env
pip install -r requirements.txt
python main.py
```

> YOLOv8n weights (`models/yolov8n.pt`) are downloaded automatically on first run via ultralytics.

## API overview

### Auth
| Method | Path                          | Description          |
|--------|-------------------------------|----------------------|
| POST   | /api/v1/auth/register         | Register user        |
| POST   | /api/v1/auth/login            | Login → JWT tokens   |
| POST   | /api/v1/auth/refresh          | Rotate refresh token |
| POST   | /api/v1/auth/logout           | Revoke one session   |
| POST   | /api/v1/auth/logout-all       | Revoke all sessions  |

Refresh tokens are **single-use and stored only as SHA-256 hashes** (`refreshtokens`
collection). Each refresh rotates the token; replaying a consumed token revokes every
session for that account. Expired rows are removed by a MongoDB TTL index.

Legacy plaintext tokens in `users.refreshTokens` are migrated lazily on first use.
To migrate them all at once:

```bash
cd backend && node src/scripts/migrateRefreshTokens.js
```

### Videos
| Method | Path                          | Description               |
|--------|-------------------------------|---------------------------|
| POST   | /api/v1/videos/upload         | Upload video file         |
| GET    | /api/v1/videos                | List videos (paginated)   |
| GET    | /api/v1/videos/:id            | Get video details         |
| DELETE | /api/v1/videos/:id            | Delete video + all data   |

### Processing
| Method | Path                          | Description               |
|--------|-------------------------------|---------------------------|
| POST   | /api/v1/videos/:id/process    | Queue job (`frameInterval`, `confidenceThreshold`, `objectClasses`) |
| GET    | /api/v1/jobs                  | List jobs                 |
| GET    | /api/v1/jobs/:id              | Get job status/progress   |
| POST   | /api/v1/jobs/:id/cancel       | Cancel active job         |
| POST   | /api/v1/jobs/:id/retry        | Retry failed/cancelled job|
| GET    | /api/v1/jobs/claim            | Worker job claim (secret) |

### Detections & Search
| Method | Path                              | Description                    |
|--------|-----------------------------------|--------------------------------|
| GET    | /api/v1/videos/:id/detections     | Filtered detections            |
| GET    | /api/v1/videos/:id/events         | Tracks grouped by trackId      |
| GET    | /api/v1/videos/:id/events/:trackId| Detections for one track (video-scoped — preferred) |
| GET    | /api/v1/events/:id                | Legacy track lookup (own videos only; optional ?videoId=) |
| POST   | /api/v1/search                    | Cross-video visual search      |
| POST   | /api/v1/search/ai                 | Turn a plain-English request into search filters |
| GET    | /api/v1/search/history            | Past searches                  |

### Incidents & Clips
| Method | Path                              | Description                    |
|--------|-----------------------------------|--------------------------------|
| GET    | /api/v1/incidents                 | Review queue across all videos (`status`, `type`, `severity`, `assignee`, `sort`, `page`, `limit`) |
| PATCH  | /api/v1/incidents/:id             | Triage: `reviewStatus`, `severity`, `assigneeId`, `note` |
| POST   | /api/v1/incidents/:id/notes       | Append an investigation note   |
| GET    | /api/v1/videos/:id/incidents      | Incidents for one video        |
| GET    | /api/v1/incidents/:id             | Single incident                |
| POST   | /api/v1/clips                     | Save a clip for later          |
| GET    | /api/v1/clips                     | List saved clips               |
| GET    | /api/v1/clips/:id                 | Stream a saved clip (Range supported) |
| DELETE | /api/v1/clips/:id                 | Delete a saved clip            |

Incident review states: `new → acknowledged → investigating → resolved | dismissed`.

### Faces & People
| Method | Path                              | Description                    |
|--------|-----------------------------------|--------------------------------|
| GET    | /api/v1/faces/people              | List registered people         |
| POST   | /api/v1/faces/people              | Register a person from a photo |
| GET    | /api/v1/faces/people/:id          | Person details                 |
| PATCH  | /api/v1/faces/people/:id          | Rename / update notes          |
| POST   | /api/v1/faces/people/:id/photo     | Replace enrolment photo        |
| DELETE | /api/v1/faces/people/:id          | Delete a person                |
| POST   | /api/v1/faces/search              | Search videos by a photo       |
| GET    | /api/v1/faces/search/:jobId       | Poll a photo search job        |
| GET    | /api/v1/faces/appearances         | Faces detected in videos       |
| GET    | /api/v1/faces/stats               | Counters for the Faces page    |

Face matching runs during video processing: person tracks produce sampled
face crops stored in `facesamples`. Enrolled people are matched by cosine
similarity (default threshold 0.40) and the result is written to the
matching detections as `detection.face`.

### Media
| Method | Path                              | Description                    |
|--------|-----------------------------------|--------------------------------|
| GET    | /uploads/thumbnails/...           | Detection/video thumbnails (**requires** `?token=<access token>`) |
| GET    | /uploads/faces/...                | Person portraits & face crops (**requires** `?token=<access token>`) |

### Playback
| Method | Path                              | Description                    |
|--------|-----------------------------------|--------------------------------|
| GET    | /api/v1/videos/:id/stream         | HTTP range-request streaming   |
| GET    | /api/v1/videos/:id/clip           | FFmpeg clip by startTime/endTime (s) |

## Environment variables

### backend/.env
```
PORT=5000
MONGODB_URI=mongodb://localhost:27017/videoai
JWT_SECRET=<strong-secret>
JWT_REFRESH_SECRET=<strong-secret>
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
FRONTEND_URL=http://localhost:3000
WORKER_SECRET=<strong-secret>
UPLOAD_DIR=uploads
MAX_FILE_SIZE=2147483648
# Optional: request throttling (defaults shown)
RATE_LIMIT_AUTH_MAX=50          # per 15 min, per IP
RATE_LIMIT_API_MAX=1200         # per minute, per IP
# AI (natural-language) search — Groq's OpenAI-compatible API (optional)
GROQ_API_KEY=
GROQ_MODEL=qwen/qwen3.8-27b
GROQ_BASE_URL=https://api.groq.com/openai/v1
# GROQ_TIMEOUT_MS=20000
# GROQ_REASONING_EFFORT=default
NODE_ENV=development
```

### worker/.env
```
MONGODB_URI=mongodb://localhost:27017/videoai
YOLO_MODEL_PATH=models/yolov8n.pt
FRAME_INTERVAL=2
CONFIDENCE_THRESHOLD=0.4
THUMBNAIL_DIR=../backend/uploads/thumbnails
TEMP_DIR=temp
WORKER_POLL_INTERVAL=5
# Frame extraction: JPEG quality (2 near-lossless .. 4 faster) and max width (0 = keep source size)
FRAME_EXTRACT_QUALITY=4
FRAME_EXTRACT_MAX_WIDTH=1280
# Decode only keyframes (huge speedup when the GOP matches the sampling interval)
FRAME_EXTRACT_KEYFRAMES_ONLY=0
# Requeue jobs whose worker stopped reporting progress for this many minutes
JOB_STALE_MINUTES=15
# Re-group track ids ByteTrack split off the same object (default on)
TRACK_MERGE_ENABLED=1
# Max seconds between a track ending and its continuation starting (0 = auto)
TRACK_MERGE_MAX_GAP=0
# Face recognition (OpenCV YuNet + SFace)
FACE_ENABLED=1
FACE_AUTO_DOWNLOAD=1
FACE_DIR=../backend/uploads/faces
FACE_MATCH_THRESHOLD=0.40
FACE_MIN_SCORE=0.60
FACE_SAMPLES_PER_TRACK=3
```

## Processing pipeline

1. **Claim** — Worker atomically claims a `queued` job from MongoDB.
2. **Metadata** — `ffprobe` extracts duration, resolution, fps.
3. **Thumbnail** — Single frame at 10% of duration.
4. **Frame extraction** — `ffmpeg` extracts JPEGs at the configured interval
   (default 2s). Tunable via `FRAME_EXTRACT_QUALITY`, `FRAME_EXTRACT_MAX_WIDTH`
   and `FRAME_EXTRACT_KEYFRAMES_ONLY`. Note: Intel QSV (`-hwaccel qsv`) was
   benchmarked and is *not* faster at 720p (GPU→CPU transfer negates the gain);
   it only helps at 4K+. The big win is `FRAME_EXTRACT_KEYFRAMES_ONLY=1`
   when the video's keyframe interval matches the sampling interval.
5. **Detection** — YOLOv8 identifies the object classes selected for the job.
   The default profile covers people, vehicles and animals; the analysis dialog
   can add any other COCO-80 group (sports gear, food, furniture, electronics,
   street objects) so detection fits the content. See **Object classes** below.
6. **Tracking** — ByteTrack assigns persistent `track_id` across frames, with
   one tracker per object class so an id never jumps between a person and a
   vehicle.
7. **Duplicate grouping** — Tracks that ByteTrack split off the same object
   (fragmented or concurrent ids) are merged under one canonical `trackId`, so
   each object appears as a single event. See `worker/src/track_merger.py`.
8. **Attributes** — Dominant clothing/vehicle color estimated from HSV crop.
9. **Incident detection** — Falls (upright → horizontal transition with
   upright history and confirmation) and vehicle collisions (overlap + speed
   loss, with duplicate vehicles rejected). Incident windows carry onset/end
   timestamps so clips stay aligned to the event.
10. **Save** — Bulk insert detections + incidents + thumbnails into MongoDB.
11. **Complete** — Job and video statuses updated to `completed`.

Existing videos keep the track ids saved by earlier runs; use **Reprocess** on a
video's card or its detail page to apply the current tracking and grouping
rules. The previous detections stay visible until the new run replaces them.

## Object classes

The worker detects the standard COCO-80 classes. Before processing or
reprocessing a video, open the analysis dialog to pick the groups that matter:

| Group | Examples |
|-------|----------|
| People | person |
| Vehicles | car, motorcycle, truck, bus, bicycle, train, airplane, boat |
| Animals | bird, cat, dog, horse, sheep, cow, elephant, bear, zebra, giraffe |
| Sports & play | sports ball, frisbee, skis, skateboard, tennis racket |
| Bags & accessories | backpack, umbrella, handbag, tie, suitcase |
| Food & drink | pizza, cake, banana, cup, bottle, bowl |
| Home & furniture | chair, couch, bed, tv, refrigerator |
| Tech & personal | laptop, cell phone, keyboard, book |
| Street & signs | traffic light, stop sign, bench |

Selections are stored on the job as `settings.objectClasses`; omitting the field
keeps the worker's default profile.

## Search filters

| Filter          | Values                                              |
|-----------------|-----------------------------------------------------|
| `videoIds`      | Array of video IDs                                  |
| `dateRange`     | `{ start, end }` — recording date                   |
| `timeRange`     | `{ start, end }` — HH:MM within day                 |
| `objectType`    | any COCO-80 class (`person`, `dog`, `pizza`, …), or `vehicle` / `animal` |
| `clothingColor` | red, orange, yellow, green, blue, purple, pink, white, gray, black, brown |
| `minConfidence` | 0.0 – 1.0                                           |
| `cameraLocation`| Text search against the source name and location    |

## AI search

The Search page has a plain-language box above the filters. On submit the
backend sends the request to an OpenAI-compatible chat-completions endpoint
(Groq by default) and gets back a structured filter object, an optional
transcript term, and the index to search:

```
"a person in a red shirt on the main stage yesterday"
  → { filters: { objectType: "person", shirtColor: "red",
                 cameraLocation: "main stage",
                 dateRange: { start: "2026-11-30", end: "2026-11-30" } },
      transcriptQuery: "",
      searchMode: "visual" }

"who talked about the delivery?"
  → { filters: {},
      transcriptQuery: "delivery",
      searchMode: "transcript" }
```

AI search understands both indexes. To pick transcript terms that actually
occur, the backend also passes the model a short excerpt of the caller's most
recent speech transcripts. The filters are sanitised against a whitelist and
against the caller's own videos and registered people, then the frontend runs
the normal `POST /search` and/or `POST /search/transcript`. This keeps
pagination, search history and result rendering identical to a manually built
search. Model output is never used as a raw database query.

`searchMode` is `visual`, `transcript`, or `both`. A transcript-only request
skips the detection search; a combined request runs both and shows the
detections and the matching spoken lines side by side.

Set `GROQ_API_KEY` in `backend/.env` to enable it. Any OpenAI-compatible
endpoint works: for xAI's Grok API set
`GROQ_BASE_URL=https://api.x.ai/v1` and pick a Grok model in `GROQ_MODEL`.
If no key is set, the endpoint returns `503` and the rest of the app works
unchanged.

## Project structure

```
videoAI/
├── frontend/          React app (Tailwind, React Query)
├── backend/           Express API server
│   ├── src/
│   │   ├── config/    DB + Multer config
│   │   ├── models/    Mongoose schemas
│   │   ├── middleware/Auth + error handler
│   │   ├── routes/    Express routers
│   │   └── controllers/
│   └── uploads/       Video files + thumbnails
├── worker/            Python processing worker
│   ├── src/           Pipeline modules
│   ├── models/        YOLO weights (auto-downloaded)
│   └── temp/          Per-job frame scratch space
└── README.md
```
