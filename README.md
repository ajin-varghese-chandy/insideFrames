# insideFrames — CCTV Video Analysis System

Analyze CCTV recordings with YOLO object detection, ByteTrack tracking, and visual search.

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

## Docker Compose (all services)

```bash
# Copy and configure env files first
cp backend/.env.example backend/.env
cp worker/.env.example  worker/.env

docker compose up --build
```

| URL                        | Service        |
|----------------------------|----------------|
| http://localhost:3000      | Frontend       |
| http://localhost:5000      | Backend API    |
| http://localhost:5000/health | Health check |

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
| POST   | /api/v1/videos/:id/process    | Queue processing job      |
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
| POST   | /api/v1/faces/search              | Search footage by a photo      |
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
5. **Detection** — YOLOv8 identifies people, cars, motorcycles, trucks, buses, bicycles, animals.
6. **Tracking** — ByteTrack assigns persistent `track_id` across frames, with
   one tracker per object class so an id never jumps between a person and a
   vehicle.
7. **Duplicate grouping** — Tracks that ByteTrack split off the same object
   (fragmented or concurrent ids) are merged under one canonical `trackId`, so
   each object appears as a single event. See `worker/src/track_merger.py`.
8. **Attributes** — Dominant clothing/vehicle color estimated from HSV crop.
9. **Save** — Bulk insert detections + thumbnails into MongoDB.
10. **Complete** — Job and video statuses updated to `completed`.

Existing videos keep the track ids saved by earlier runs; use **Reprocess** on a
video's card or its detail page to apply the current tracking and grouping
rules. The previous detections stay visible until the new run replaces them.

## Search filters

| Filter          | Values                                              |
|-----------------|-----------------------------------------------------|
| `videoIds`      | Array of video IDs                                  |
| `dateRange`     | `{ start, end }` — recording date                   |
| `timeRange`     | `{ start, end }` — HH:MM within day                 |
| `objectType`    | person, car, motorcycle, truck, bus, bicycle, animal|
| `clothingColor` | red, orange, yellow, green, blue, purple, pink, white, gray, black, brown |
| `minConfidence` | 0.0 – 1.0                                           |
| `cameraLocation`| Text search against location field                  |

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
├── docker-compose.yml
└── README.md
```
