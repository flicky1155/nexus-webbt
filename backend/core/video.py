import random
from core.config import config

def get_random_video():
    vids = config.get("video_urls", [])
    if not vids:
        return None
    return random.choice(vids)
