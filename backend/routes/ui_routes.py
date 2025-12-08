from flask import Blueprint, render_template

ui_blueprint = Blueprint("ui", __name__)

@ui_blueprint.route("/")
def home():
    return render_template("index.html")

@ui_blueprint.route("/settings")
def settings():
    return render_template("settings.html")

@ui_blueprint.route("/videos")
def videos():
    return render_template("videos.html")

@ui_blueprint.route("/bridge")
def bridge():
    return render_template("bridge.html")
