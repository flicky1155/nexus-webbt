from flask import Blueprint, request, jsonify
from core.video import get_random_video
from core.config import config, save_config

video_blueprint = Blueprint("videos_api", __name__)

@video_blueprint.route("/random")
def random_video():
    return jsonify({"video": get_random_video()})

@video_blueprint.route("/", methods=["POST"])
def update():
    vids = request.json.get("videos", [])
    config["video_urls"] = vids
    save_config()
    return jsonify({"ok": True, "videos": vids})
