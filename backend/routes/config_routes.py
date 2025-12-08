from flask import Blueprint, request, jsonify
from core.config import config, save_config

config_blueprint = Blueprint("cfg", __name__)

@config_blueprint.route("/", methods=["GET"])
def get():
    return jsonify(config)

@config_blueprint.route("/", methods=["POST"])
def update():
    data = request.json or {}
    for k, v in data.items():
        config[k] = v
    save_config()
    return jsonify({"ok": True, "config": config})
