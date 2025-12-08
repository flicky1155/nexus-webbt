from core.config import session, config, save_session

def register_violation():
    if not config.get("head_tracking_enabled"):
        return
    session["violations"] = session.get("violations", 0) + 1
    save_session()
