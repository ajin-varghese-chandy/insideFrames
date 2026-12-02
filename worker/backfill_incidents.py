"""
Backfill incidents from already-saved detections.

Pulls every detection for each completed video from MongoDB and runs the
current incident heuristics over them.

By default this is a dry run: it prints what the heuristics found so the
tunables can be sanity-checked. Pass ``--write`` to replace the stored
incidents for every video with the new results.

    python backfill_incidents.py            # preview only
    python backfill_incidents.py --write    # replace stored incidents
"""
import sys, os, logging
sys.path.insert(0, os.path.dirname(__file__))
logging.basicConfig(level=logging.INFO, format='%(levelname)s: %(message)s')

from src.db import get_db, get_client
from src.config import Config
from src.event_detector import detect_events

WRITE = "--write" in sys.argv


def run():
    db = get_db()

    # Group all detections by videoId
    pipeline = [
        {'$group': {'_id': '$videoId', 'count': {'$sum': 1}}}
    ]
    videos = list(db.detections.aggregate(pipeline))
    print(f"Videos with detections: {len(videos)}")
    print(f"Mode: {'REPLACE stored incidents' if WRITE else 'dry run (use --write to save)'}")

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

        # Run incident detection (no writes until the whole video is analysed)
        thumbs_dir = os.path.join(Config.THUMBNAIL_DIR, 'backfill')
        os.makedirs(thumbs_dir, exist_ok=True)
        incidents = detect_events(dets, thumbs_dir, db, None, video_id, persist=False)
        for inc in incidents:
            print(f"  >> {inc['type']} @ {inc['timestamp']}s  conf={inc['confidence']}  {inc['description'][:60]}")
        total_incidents += len(incidents)

        if WRITE:
            # Replace, never append: rerunning the backfill must not duplicate
            # the same event under a new _id.
            removed = db.incidents.delete_many({'videoId': v['_id']}).deleted_count
            if incidents:
                db.incidents.insert_many(incidents, ordered=False)
            print(f"  stored {len(incidents)} incident(s), removed {removed} old")

    verb = "created" if WRITE else "detected (dry run)"
    print(f"\nTOTAL incidents {verb}: {total_incidents}")
    get_client().close()


if __name__ == "__main__":
    run()
