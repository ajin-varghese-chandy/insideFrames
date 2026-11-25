"""
Backfill incidents from already-saved detections.

Pulls every detection for each completed video from MongoDB, feeds them
through detect_events, and persists the results. Also prints what the
heuristics found so we can sanity-check the tunables.
"""
import sys, os, logging
sys.path.insert(0, os.path.dirname(__file__))
logging.basicConfig(level=logging.INFO, format='%(levelname)s: %(message)s')

from src.db import get_db, get_client
from src.config import Config
from src.event_detector import detect_events, _bbox_iou

def run():
    db = get_db()

    # Group all detections by videoId
    pipeline = [
        {'$group': {'_id': '$videoId', 'count': {'$sum': 1}}}
    ]
    videos = list(db.detections.aggregate(pipeline))
    print(f"Videos with detections: {len(videos)}")

    total_incidents = 0
    for v in videos:
        video_id = str(v['_id'])
        dets = list(db.detections.find({'videoId': v['_id']}).sort('frameNumber', 1))
        print(f"\n=== video {video_id}: {len(dets)} detections ===")

        # Sanity: print person track aspect-ratio ranges
        people = [d for d in dets if d.get('objectType') == 'person']
        ratios = []
        for d in people:
            bb = d.get('boundingBox', {})
            if bb.get('width', 0) > 0:
                ratios.append(bb['height'] / bb['width'])
        if ratios:
            print(f"  person h/w ratios: min={min(ratios):.2f} max={max(ratios):.2f} n={len(ratios)}")

        vehicles = [d for d in dets if d.get('objectType') in ('car','motorcycle','truck','bus','bicycle')]
        print(f"  vehicle detections: {len(vehicles)}")

        # Run incident detection
        thumbs_dir = os.path.join(Config.THUMBNAIL_DIR, 'backfill')
        os.makedirs(thumbs_dir, exist_ok=True)
        incidents = detect_events(dets, thumbs_dir, db, 'backfill', video_id)
        for inc in incidents:
            print(f"  >> {inc['type']} @ {inc['timestamp']}s  conf={inc['confidence']}  {inc['description'][:60]}")
        total_incidents += len(incidents)

    print(f"\nTOTAL incidents created: {total_incidents}")
    get_client().close()

run()
