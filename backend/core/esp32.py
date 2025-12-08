import requests
from core.config import config

def esp32_unlock():
    url = config.get("esp32_url", "").rstrip("/")
    pulse = int(config.get("esp32_unlock_pulse_sec", 30))
    if not url:
        return False
    try:
        requests.get(f"{url}/unlock?pulse={pulse}", timeout=3)
        return True
    except:
        return False

def esp32_lock():
    url = config.get("esp32_url", "").rstrip("/")
    if not url:
        return False
    try:
        requests.get(f"{url}/lock", timeout=3)
        return True
    except:
        return False
