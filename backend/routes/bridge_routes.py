from flask import Blueprint, request, jsonify
from core.bridge import send_bridge

bridge_blueprint = Blueprint("bridge_api", __name__)

@bridge_blueprint.route("/send", methods=["POST"])
def send():
    data = request.json
    send_bridge(data.get("event"), data.get("value"))
    return jsonify({"ok": True})
