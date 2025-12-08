import time
from core.config import session, save_session
from core.esp32 import esp32_lock, esp32_unlock

def start_session(pwait, decision, delay, main_min, main_max):
    session.update({
        "phase": "prewait",
        "phase_end": time.time() + pwait * 60,
        "pwait": pwait,
        "decision": decision,
        "delay": delay,
        "main_min": main_min,
        "main_max": main_max
    })
    save_session()

def update_session():
    now = time.time()
    if session.get("phase") == "idle":
        return session
    
    end = session["phase_end"]

    if session["phase"] == "prewait" and now >= end:
        session["phase"] = "decision"
        session["phase_end"] = now + session["decision"] * 60

    elif session["phase"] == "decision" and now >= end:
        session["phase"] = "delay"
        session["phase_end"] = now + session["delay"] * 60

    elif session["phase"] == "delay" and now >= end:
        esp32_unlock()
        d = (session["main_min"] + session["main_max"]) / 2
        session["phase"] = "main"
        session["phase_end"] = now + d * 60

    elif session["phase"] == "main" and now >= end:
        esp32_lock()
        session["phase"] = "finished"

    save_session()
    return session

def abort_session():
    esp32_lock()
    session["phase"] = "idle"
    save_session()
