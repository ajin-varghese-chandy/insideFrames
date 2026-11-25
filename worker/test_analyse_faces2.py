import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from src.config import Config
from src.db import get_db, close_client
from src.face_tasks import analyse_video_faces
from bson import ObjectId

db = get_db()
job_id = None
# find a completed video job
j = db.jobs.find_one({"status":"completed","videoId":{"$exists":True}})
job_id = str(j["_id"])
print("job", job_id)
dets = list(db.detections.find({"jobId": ObjectId(job_id)}))
print("dets", len(dets))
hits = analyse_video_faces(dets, job_id)
print("hits", len(hits))
for h in hits[:3]:
    print("  thumb:", h["thumbnailPath"], "exists:", os.path.isfile(h["thumbnailPath"]))
# resolve absolute
for h in hits[:1]:
    print("  abs:", os.path.abspath(h["thumbnailPath"]))
close_client()
