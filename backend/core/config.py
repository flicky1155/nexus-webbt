import os, json

BASE = os.path.dirname(os.path.dirname(__file__))
CONFIG_DIR = os.path.join(BASE, "../config")
CONFIG_FILE = os.path.join(CONFIG_DIR, "config.json")
SESSION_FILE = os.path.join(CONFIG_DIR, "session.json")

config = {}
session = {}

DEFAULTS = {
    "esp32_url": "",
    "esp32_unlock_pulse_sec": 30,
    "video_urls": [],
    "video_enabled": True,
    "strict_mode": False,
    "hardcore_mode": False,
    "lock_to_7am": False,
    "head_tracking_enabled": True,
    "external_bridge_enabled": False,
    "external_bridge_url": "",
    "voice_enabled": False,
    "voice_persona": "neutral"
}

def load_config():
    global config
    try:
        with open(CONFIG_FILE, "r") as f:
            config = json.load(f)
    except:
        config = DEFAULTS.copy()

    for k, v in DEFAULTS.items():
        config.setdefault(k, v)

    save_config()
    load_session()
    return config

def save_config():
    with open(CONFIG_FILE, "w") as f:
        json.dump(config, f, indent=2)

def load_session():
    global session
    try:
        with open(SESSION_FILE, "r") as f:
            session = json.load(f)
    except:
        session = {"phase": "idle"}

def save_session():
    with open(SESSION_FILE, "w") as f:
        json.dump(session, f, indent=2)
