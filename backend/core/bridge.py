import requests
from core.config import config

def send_bridge(event, value):
    if not config.get("external_bridge_enabled"):
        return False
    url = config.get("external_bridge_url")
    if not url:
        return False
    try:
        requests.post(url, json={"event": event, "value": value}, timeout=3)
        return True
    except:
        return False
