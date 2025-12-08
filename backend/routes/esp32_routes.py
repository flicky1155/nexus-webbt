from flask import Blueprint, jsonify
from core.esp32 import esp32_lock, esp32_unlock

esp32_blueprint = Blueprint("esp32", __name__)

@esp32_blueprint.route("/lock")
def lock():
    esp32_lock()
    return jsonify({"ok": True})

@esp32_blueprint.route("/unlock")
def unlock():
    esp32_unlock()
    return jsonify({"ok": True})
