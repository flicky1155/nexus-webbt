from flask import Blueprint, request, jsonify
from core.session_engine import start_session, update_session, abort_session

session_blueprint = Blueprint("session", __name__)

@session_blueprint.route("/start", methods=["POST"])
def start():
    data = request.json
    start_session(
        data["prewait"],
        data["decision"],
        data["delay"],
        data["main_min"],
        data["main_max"]
    )
    return jsonify({"ok": True})

@session_blueprint.route("/status")
def status():
    return jsonify(update_session())

@session_blueprint.route("/abort")
def abort():
    abort_session()
    return jsonify({"ok": True})
