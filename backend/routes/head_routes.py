from flask import Blueprint, jsonify
from core.head_tracking import register_violation

head_blueprint = Blueprint("head_api", __name__)

@head_blueprint.route("/violation")
def violation():
    register_violation()
    return jsonify({"ok": True})
