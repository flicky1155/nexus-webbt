import os
import json
import time
import random
import datetime
import requests
from flask import Flask, render_template, request, jsonify

# ---------- Paths & globals ----------

BACKEND_DIR = os.path.abspath(os.path.dirname(__file__))
ROOT_DIR = os.path.dirname(BACKEND_DIR)
CONFIG_DIR = os.path.join(ROOT_DIR, "config")
FRONTEND_DIR = os.path.join(ROOT_DIR, "frontend")

os.makedirs(CONFIG_DIR, exist_ok=True)

CONFIG_FILE = os.path.join(CONFIG_DIR, "config.json")
SESSION_FILE = os.path.join(CONFIG_DIR, "session.json")

DEFAULT_ESP32_URL = "http://192.168.1.50"

app = Flask(
    __name__,
    template_folder=os.path.join(FRONTEND_DIR, "templates"),
    static_folder=os.path.join(FRONTEND_DIR, "static"),
)

config = {}
session_state = {}

# ---------- Config helpers ----------


def load_config():
    global config
    try:
        with open(CONFIG_FILE, "r") as f:
            cfg = json.load(f)
    except Exception:
        cfg = {}

    defaults = {
        "esp32_url": DEFAULT_ESP32_URL,
        # Unlock pulse length in seconds (coil energised, then off)
        "unlock_pulse_sec": 30,
        # Video configuration
        "video_urls": [],
        "video_enabled": True,
        # Focus popup (browser / VR window)
        "focus_popup_enabled": True,
        "focus_delay_sec": 600,  # 10 minutes
        "focus_mode": "browser",  # browser / vr / both

        # Session rules
        "strict_mode": False,
        "hardcore_mode": False,
        "lock_to_7am": False,

        # Head tracking / focus
        "head_tracking_enabled": True,
        "video_autopause_enabled": True,
        "head_mistress_control": True,
        "head_user_min_down_deg": 20,
        "head_user_max_down_deg": 45,
        "head_user_min_away_deg": 25,
        "head_user_max_away_deg": 60,
        "head_user_min_still_sec": 5,
        "head_user_max_still_sec": 20,
        "head_user_min_debounce_ms": 3000,
        "head_user_max_debounce_ms": 7000,

        # External bridge (xtoys / webhooks / scripts)
        "external_bridge_enabled": False,
        "external_bridge_url": "",

        # Voice
        "voice_enabled": False,
        "voice_persona": "neutral",
    }

    for k, v in defaults.items():
        cfg.setdefault(k, v)

    config = cfg
    save_config(cfg)


def save_config(cfg=None):
    if cfg is None:
        cfg = config
    with open(CONFIG_FILE, "w") as f:
        json.dump(cfg, f, indent=2)


def reset_session():
    global session_state
    session_state = {
        "active": False,
        "phase": "idle",  # idle, pre_wait, decision_hold, punishment_delay, main, lockout, finished
        "created_at": None,
        "start_time": None,
        "pre_wait_sec": 0,
        "decision_hold_sec": 0,
        "punishment_delay_sec": 0,
        "main_duration_sec": 0,
        "total_added_sec": 0,
        "mistress_message": "",
        "last_event": "",
        "head_violation_count": 0,
        "head_thresholds": None,
        "coyote_pulse_pending": False,
        "esp_locked": False,
    }
    save_session()


def load_session():
    global session_state
    try:
        with open(SESSION_FILE, "r") as f:
            session_state = json.load(f)
    except Exception:
        reset_session()


def save_session():
    with open(SESSION_FILE, "w") as f:
        json.dump(session_state, f, indent=2)


# Load config + session on import
load_config()
load_session()

# ---------- Head tracking helpers ----------


def choose_head_thresholds(violation_count=0):
    """Hybrid mistress mode: random inside user bounds, tighter with violations."""
    if not config.get("head_tracking_enabled", True):
        return None

    min_down = int(config.get("head_user_min_down_deg", 20))
    max_down = int(config.get("head_user_max_down_deg", 45))
    min_away = int(config.get("head_user_min_away_deg", 25))
    max_away = int(config.get("head_user_max_away_deg", 60))
    min_still = int(config.get("head_user_min_still_sec", 5))
    max_still = int(config.get("head_user_max_still_sec", 20))
    min_debounce = int(config.get("head_user_min_debounce_ms", 3000))
    max_debounce = int(config.get("head_user_max_debounce_ms", 7000))

    mistress = bool(config.get("head_mistress_control", True))

    if max_down < min_down:
        max_down = min_down
    if max_away < min_away:
        max_away = min_away
    if max_still < min_still:
        max_still = min_still
    if max_debounce < min_debounce:
        max_debounce = min_debounce

    if not mistress:
        down = (min_down + max_down) // 2
        away = (min_away + max_away) // 2
        still = (min_still + max_still) // 2
        debounce = (min_debounce + max_debounce) // 2
    else:
        down = random.randint(min_down, max_down)
        away = random.randint(min_away, max_away)
        still = random.randint(min_still, max_still)
        debounce = random.randint(min_debounce, max_debounce)

        # Tighten with each violation
        down = max(min_down, down - violation_count * 2)
        away = max(min_away, away - violation_count * 3)
        still = max(min_still, still - violation_count * 1)
        debounce = max(min_debounce, debounce - violation_count * 250)

    return {
        "down_deg": down,
        "away_deg": away,
        "still_sec": still,
        "debounce_ms": debounce,
    }


def mistress_head_punishment_choice():
    """Decide punishment for a head violation."""
    roll = random.random()
    actions = {
        "add_time_min": 0,
        "coyote_pulse": False,
        "force_hood": False,
        "switch_video": False,
        "message": "",
    }

    if roll < 0.25:
        actions["message"] = "You looked away. Keep your attention where it belongs."
    elif roll < 0.55:
        extra = random.randint(5, 20)
        actions["add_time_min"] = extra
        actions["message"] = f"You lost focus. +{extra} minutes added."
    elif roll < 0.75:
        actions["coyote_pulse"] = True
        actions["message"] = "That lapse did not go unnoticed."
    elif roll < 0.9:
        actions["force_hood"] = True
        actions["switch_video"] = True
        actions["message"] = "If you drift, I narrow your world down for you."
    else:
        extra = random.randint(10, 30)
        actions["add_time_min"] = extra
        actions["coyote_pulse"] = True
        actions["force_hood"] = True
        actions["switch_video"] = True
        actions["message"] = (
            f"You keep testing limits. +{extra} minutes and refocused attention."
        )
    return actions


# ---------- ESP32 helpers ----------


def _esp32_call(path, params=None):
    base = str(config.get("esp32_url", "") or "").rstrip("/")
    if not base:
        print("ESP32: no URL configured.")
        return False
    url = base + path
    try:
        r = requests.get(url, params=params, timeout=5)
        print("ESP32 call:", url, r.status_code, r.text[:200])
        return True
    except Exception as e:
        print("ESP32 error:", e)
        return False


def esp32_lock():
    """
    Fail-secure lock: for a normally-locked device (no power = locked),
    /lock is simply 'make sure coil is off'.
    """
    return _esp32_call("/lock")


def esp32_unlock():
    """
    Unlock = energise coil for a short pulse (default 30s) then power off
    (the ESP32 sketch enforces the timing).
    """
    secs = int(config.get("unlock_pulse_sec", 30) or 30)
    return _esp32_call("/unlock", params={"secs": secs})


# ---------- External bridge (xtoys / webhooks / scripts) ----------


def send_bridge_event(event_type, payload=None):
    if not config.get("external_bridge_enabled", False):
        return
    url = (config.get("external_bridge_url") or "").strip()
    if not url:
        return
    body = {
        "source": "nexus",
        "event": event_type,
        "timestamp": time.time(),
        "payload": payload or {},
    }
    try:
        requests.post(url, json=body, timeout=5)
    except Exception as e:
        print("Bridge error:", e)


# ---------- Basic pages ----------


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/settings")
def settings_page():
    return render_template("settings.html")


@app.route("/videos")
def videos_page():
    return render_template("videos.html")


@app.route("/bridge")
def bridge_page():
    return render_template("bridge.html")


@app.route("/focus")
def focus_page():
    return render_template("focus.html")


@app.route("/esp32")
def esp32_page():
    return render_template("esp32.html")


# ---------- Config endpoints ----------


@app.route("/config", methods=["GET", "POST"])
def config_endpoint():
    global config
    if request.method == "GET":
        return jsonify(config)

    data = request.get_json(force=True, silent=True) or {}

    for key in (
        "esp32_url",
        "unlock_pulse_sec",
        "video_enabled",
        "focus_popup_enabled",
        "focus_delay_sec",
        "focus_mode",
        "strict_mode",
        "hardcore_mode",
        "lock_to_7am",
        "head_tracking_enabled",
        "video_autopause_enabled",
        "head_mistress_control",
        "head_user_min_down_deg",
        "head_user_max_down_deg",
        "head_user_min_away_deg",
        "head_user_max_away_deg",
        "head_user_min_still_sec",
        "head_user_max_still_sec",
        "head_user_min_debounce_ms",
        "head_user_max_debounce_ms",
        "external_bridge_enabled",
        "external_bridge_url",
        "voice_enabled",
        "voice_persona",
    ):
        if key in data:
            config[key] = data[key]

    save_config(config)
    return jsonify({"ok": True, "config": config})


@app.route("/test_lock", methods=["POST"])
def test_lock():
    ok = esp32_lock()
    return jsonify({"ok": ok})


@app.route("/test_unlock", methods=["POST"])
def test_unlock():
    ok = esp32_unlock()
    return jsonify({"ok": ok})


# ---------- Video config endpoints ----------

MISTRESS_VIDEO_URLS = []  # extra URLs if you want to hardcode any


@app.route("/video_config", methods=["GET", "POST"])
def video_config():
    global config
    if request.method == "GET":
        return jsonify({
            "video_urls": config.get("video_urls", []),
            "video_enabled": config.get("video_enabled", True),
        })

    data = request.get_json(force=True, silent=True) or {}
    urls = data.get("video_urls", [])
    if not isinstance(urls, list):
        urls = []
    config["video_urls"] = [
        u for u in urls if isinstance(u, str) and u.strip()
    ]
    config["video_enabled"] = bool(data.get("video_enabled", True))
    save_config(config)
    return jsonify({"ok": True})


@app.route("/video_random")
def video_random():
    urls = list(config.get("video_urls", [])) + list(MISTRESS_VIDEO_URLS)
    urls = [u for u in urls if isinstance(u, str) and u.strip()]
    if not urls:
        return jsonify({"error": "No videos configured"}), 400
    url = random.choice(urls)
    return jsonify({"url": url})


@app.route("/video_violation", methods=["POST"])
def video_violation():
    """
    User pressed 'I can't watch this' on the focus video.
    Adds time as punishment.
    """
    global session_state
    if not session_state.get("active"):
        return jsonify({"ok": True, "note": "No active session."})

    extra_min = random.randint(5, 30)
    if config.get("hardcore_mode"):
        extra_min += random.randint(10, 30)

    extra_sec = extra_min * 60
    phase = session_state.get("phase", "idle")

    if phase in ("pre_wait", "decision_hold", "punishment_delay"):
        session_state["punishment_delay_sec"] = (
            session_state.get("punishment_delay_sec", 0) + extra_sec
        )
    elif phase in ("main", "lockout"):
        session_state["main_duration_sec"] = (
            session_state.get("main_duration_sec", 0) + extra_sec
        )

    session_state["total_added_sec"] = session_state.get("total_added_sec", 0) + extra_sec
    session_state["mistress_message"] = (
        f"You tried to exit the focus material. +{extra_min} minutes."
    )
    session_state["last_event"] = "video_violation"
    session_state["coyote_pulse_pending"] = True
    save_session()

    send_bridge_event("VIDEO_VIOLATION", {"extra_min": extra_min, "phase": phase})

    return jsonify({"ok": True, "extra_min": extra_min})


# ---------- Head tracking endpoints ----------


@app.route("/head_config", methods=["GET", "POST"])
def head_config():
    global config
    if request.method == "GET":
        return jsonify({
            "head_tracking_enabled": config.get("head_tracking_enabled", True),
            "video_autopause_enabled": config.get("video_autopause_enabled", True),
            "head_mistress_control": config.get("head_mistress_control", True),
            "head_user_min_down_deg": config.get("head_user_min_down_deg", 20),
            "head_user_max_down_deg": config.get("head_user_max_down_deg", 45),
            "head_user_min_away_deg": config.get("head_user_min_away_deg", 25),
            "head_user_max_away_deg": config.get("head_user_max_away_deg", 60),
            "head_user_min_still_sec": config.get("head_user_min_still_sec", 5),
            "head_user_max_still_sec": config.get("head_user_max_still_sec", 20),
            "head_user_min_debounce_ms": config.get("head_user_min_debounce_ms", 3000),
            "head_user_max_debounce_ms": config.get("head_user_max_debounce_ms", 7000),
        })

    data = request.get_json(force=True, silent=True) or {}

    def clamp_int(key, default, lo, hi):
        try:
            val = int(data.get(key, default))
        except Exception:
            val = default
        return max(lo, min(hi, val))

    config["head_tracking_enabled"] = bool(data.get("head_tracking_enabled", True))
    config["video_autopause_enabled"] = bool(data.get("video_autopause_enabled", True))
    config["head_mistress_control"] = bool(data.get("head_mistress_control", True))

    config["head_user_min_down_deg"] = clamp_int("head_user_min_down_deg", 20, 5, 80)
    config["head_user_max_down_deg"] = clamp_int("head_user_max_down_deg", 45, 5, 80)
    config["head_user_min_away_deg"] = clamp_int("head_user_min_away_deg", 25, 5, 90)
    config["head_user_max_away_deg"] = clamp_int("head_user_max_away_deg", 60, 5, 90)
    config["head_user_min_still_sec"] = clamp_int("head_user_min_still_sec", 5, 1, 60)
    config["head_user_max_still_sec"] = clamp_int("head_user_max_still_sec", 20, 1, 120)
    config["head_user_min_debounce_ms"] = clamp_int(
        "head_user_min_debounce_ms", 3000, 500, 20000
    )
    config["head_user_max_debounce_ms"] = clamp_int(
        "head_user_max_debounce_ms", 7000, 500, 30000
    )

    save_config(config)
    return jsonify({"ok": True})


@app.route("/head_violation", methods=["POST"])
def head_violation():
    """Triggered by front-end when headset/orientation suggests cheating."""
    global session_state
    if not session_state.get("active"):
        return jsonify({"ok": True, "note": "No active session."})

    count = int(session_state.get("head_violation_count", 0)) + 1
    session_state["head_violation_count"] = count
    session_state["head_thresholds"] = choose_head_thresholds(violation_count=count)

    actions = mistress_head_punishment_choice()

    if config.get("hardcore_mode"):
        if actions["add_time_min"] > 0:
            actions["add_time_min"] += random.randint(5, 20)
        actions["coyote_pulse"] = True

    if actions["add_time_min"] > 0:
        extra_sec = actions["add_time_min"] * 60
        phase = session_state.get("phase", "idle")
        if phase in ("pre_wait", "decision_hold", "punishment_delay"):
            session_state["punishment_delay_sec"] = (
                session_state.get("punishment_delay_sec", 0) + extra_sec
            )
        elif phase in ("main", "lockout"):
            session_state["main_duration_sec"] = (
                session_state.get("main_duration_sec", 0) + extra_sec
            )
        session_state["total_added_sec"] = (
            session_state.get("total_added_sec", 0) + extra_sec
        )

    if actions["coyote_pulse"]:
        session_state["coyote_pulse_pending"] = True

    if actions["switch_video"]:
        session_state["last_event"] = "head_video_switch"

    session_state["mistress_message"] = actions["message"]
    save_session()

    send_bridge_event(
        "HEAD_VIOLATION",
        {
            "count": count,
            "actions": actions,
        },
    )

    return jsonify({"ok": True, "actions": actions})


# ---------- Bridge config ----------


@app.route("/bridge_config", methods=["GET", "POST"])
def bridge_config():
    if request.method == "GET":
        return jsonify({
            "external_bridge_enabled": config.get("external_bridge_enabled", False),
            "external_bridge_url": config.get("external_bridge_url", ""),
        })

    data = request.get_json(force=True, silent=True) or {}
    config["external_bridge_enabled"] = bool(
        data.get("external_bridge_enabled", False)
    )
    config["external_bridge_url"] = str(
        data.get("external_bridge_url", "")
    ).strip()
    save_config(config)
    return jsonify({"ok": True})


@app.route("/bridge_test", methods=["POST"])
def bridge_test():
    send_bridge_event("TEST", {"note": "Test event from Nexus bridge."})
    return jsonify({"ok": True})


# ---------- Session control ----------


@app.route("/start_session", methods=["POST"])
def start_session():
    """
    pre_wait_sec       = wait before lock engages
    decision_hold_sec  = extra tease time
    punishment_delay_sec = initial punishment queue
    main_min_sec / main_max_sec = random main session
    """
    global session_state
    data = request.get_json(force=True, silent=True) or {}

    if session_state.get("active"):
        return jsonify({"error": "Session already active"}), 400

    pre = int(data.get("pre_wait_sec", 0))
    dec = int(data.get("decision_hold_sec", 0))
    pun = int(data.get("punishment_delay_sec", 0))
    main_min = int(data.get("main_min_sec", 30 * 60))
    main_max = int(data.get("main_max_sec", 120 * 60))
    if main_max < main_min:
        main_max = main_min

    main = random.randint(main_min, main_max)

    reset_session()
    now = time.time()
    session_state["active"] = True

    if pre > 0:
        phase = "pre_wait"
    elif dec > 0:
        phase = "decision_hold"
    elif pun > 0:
        phase = "punishment_delay"
    else:
        phase = "main"

    session_state["phase"] = phase
    session_state["start_time"] = now
    session_state["created_at"] = now
    session_state["pre_wait_sec"] = pre
    session_state["decision_hold_sec"] = dec
    session_state["punishment_delay_sec"] = pun
    session_state["main_duration_sec"] = main
    session_state["mistress_message"] = "Session started. Your control ends here."
    session_state["head_violation_count"] = 0
    session_state["head_thresholds"] = choose_head_thresholds(violation_count=0)
    session_state["esp_locked"] = False
    session_state["last_event"] = "session_started"

    save_session()

    send_bridge_event(
        "SESSION_START",
        {
            "pre_wait_sec": pre,
            "decision_hold_sec": dec,
            "punishment_delay_sec": pun,
            "main_duration_sec": main,
        },
    )

    return jsonify({"ok": True})


@app.route("/abort_session", methods=["POST"])
def abort_session():
    global session_state
    if not session_state.get("active"):
        return jsonify({"ok": True, "note": "No active session."})

    if config.get("strict_mode") or config.get("hardcore_mode"):
        return jsonify({"error": "Abort is disabled in strict/hardcore mode."}), 403

    esp32_unlock()
    send_bridge_event("SESSION_ABORT", {})
    reset_session()
    session_state["last_event"] = "aborted"
    save_session()
    return jsonify({"ok": True, "aborted": True})


@app.route("/session_status")
def session_status():
    """
    Compute current phase & remaining seconds.
    Also handles:
      - engaging lock after pre-wait
      - 07:00 lockout
      - unlocking when finished
    """
    global session_state
    now = time.time()

    if not session_state.get("active"):
        return jsonify({
            "active": False,
            "phase": session_state.get("phase", "idle"),
            "remaining_sec": 0,
            "mistress_message": session_state.get("mistress_message", ""),
            "head_violation_count": session_state.get("head_violation_count", 0),
            "head_thresholds": session_state.get("head_thresholds", None),
            "coyote_pulse_pending": False,
            "esp_locked": session_state.get("esp_locked", False),
        })

    pre = int(session_state.get("pre_wait_sec", 0))
    dec = int(session_state.get("decision_hold_sec", 0))
    pun = int(session_state.get("punishment_delay_sec", 0))
    main = int(session_state.get("main_duration_sec", 0))
    start = float(session_state.get("start_time", now))

    elapsed = int(now - start)
    total = pre + dec + pun + main

    if elapsed < pre:
        phase = "pre_wait"
        phase_elapsed = elapsed
        phase_total = pre
    elif elapsed < pre + dec:
        phase = "decision_hold"
        phase_elapsed = elapsed - pre
        phase_total = dec
    elif elapsed < pre + dec + pun:
        phase = "punishment_delay"
        phase_elapsed = elapsed - pre - dec
        phase_total = pun
    elif elapsed < total:
        phase = "main"
        phase_elapsed = elapsed - pre - dec - pun
        phase_total = main
    else:
        # Timer fully elapsed
        if config.get("lock_to_7am"):
            now_dt = datetime.datetime.now()
            target = now_dt.replace(hour=7, minute=0, second=0, microsecond=0)
            if now_dt >= target:
                target = target + datetime.timedelta(days=1)
            remaining = int((target - now_dt).total_seconds())
            if remaining > 0:
                session_state["active"] = True
                session_state["phase"] = "lockout"
                save_session()
                return jsonify({
                    "active": True,
                    "phase": "lockout",
                    "remaining_sec": remaining,
                    "pre_wait_sec": pre,
                    "decision_hold_sec": dec,
                    "punishment_delay_sec": pun,
                    "main_duration_sec": main,
                    "mistress_message": "Lockout until 07:00.",
                    "head_violation_count": session_state.get("head_violation_count", 0),
                    "head_thresholds": session_state.get("head_thresholds", None),
                    "coyote_pulse_pending": False,
                    "esp_locked": session_state.get("esp_locked", False),
                    "elapsed_since_start_sec": elapsed,
                    "focus_popup_enabled": config.get("focus_popup_enabled", True),
                    "focus_delay_sec": config.get("focus_delay_sec", 600),
                    "focus_mode": config.get("focus_mode", "browser"),
                })

        # fully finished
        session_state["active"] = False
        session_state["phase"] = "finished"
        esp32_unlock()
        session_state["last_event"] = "finished_unlocked"
        save_session()

        send_bridge_event("SESSION_FINISHED", {})

        return jsonify({
            "active": False,
            "phase": "finished",
            "remaining_sec": 0,
            "mistress_message": "Session complete. You may release yourself.",
            "head_violation_count": session_state.get("head_violation_count", 0),
            "head_thresholds": session_state.get("head_thresholds", None),
            "coyote_pulse_pending": False,
            "esp_locked": session_state.get("esp_locked", False),
            "elapsed_since_start_sec": elapsed,
            "focus_popup_enabled": config.get("focus_popup_enabled", True),
            "focus_delay_sec": config.get("focus_delay_sec", 600),
            "focus_mode": config.get("focus_mode", "browser"),
        })

    # We've determined the phase and remaining time
    remaining = max(phase_total - phase_elapsed, 0)
    session_state["phase"] = phase

    # Engage lock as soon as pre-wait is over and we haven't locked yet
    if not session_state.get("esp_locked", False) and phase not in ("idle", "pre_wait"):
        if esp32_lock():
            session_state["esp_locked"] = True
            session_state["last_event"] = "locked"
            send_bridge_event("ESP_LOCK", {"phase": phase})

    pulse = session_state.get("coyote_pulse_pending", False)
    session_state["coyote_pulse_pending"] = False
    save_session()

    return jsonify({
        "active": True,
        "phase": phase,
        "remaining_sec": remaining,
        "pre_wait_sec": pre,
        "decision_hold_sec": dec,
        "punishment_delay_sec": pun,
        "main_duration_sec": main,
        "mistress_message": session_state.get("mistress_message", ""),
        "head_violation_count": session_state.get("head_violation_count", 0),
        "head_thresholds": session_state.get("head_thresholds", None),
        "coyote_pulse_pending": pulse,
        "esp_locked": session_state.get("esp_locked", False),
        "elapsed_since_start_sec": elapsed,
        "focus_popup_enabled": config.get("focus_popup_enabled", True),
        "focus_delay_sec": config.get("focus_delay_sec", 600),
        "focus_mode": config.get("focus_mode", "browser"),
    })


if __name__ == "__main__":
    port = int(os.environ.get("NEXUS_PORT", "8080"))
    app.run(host="0.0.0.0", port=port, debug=False)
