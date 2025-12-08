async function loadVideos() {
  try {
    const res = await fetch("/video_config");
    const data = await res.json();
    const urls = data.video_urls || [];
    document.getElementById("videoList").value = urls.join("\n");
    document.getElementById("videoEnabled").checked = !!data.video_enabled;
    document.getElementById("videoStatus").innerText = "Loaded video configuration.";
  } catch (e) {
    document.getElementById("videoStatus").innerText = "Failed to load: " + e;
  }
}

async function saveVideos() {
  const raw = document.getElementById("videoList").value;
  const enabled = document.getElementById("videoEnabled").checked;
  const urls = raw.split(/\r?\n/).map(s => s.trim()).filter(s => s.length > 0);
  const s = document.getElementById("videoStatus");
  s.innerText = "Saving…";
  try {
    const res = await fetch("/video_config", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({ video_urls: urls, video_enabled: enabled })
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      s.innerText = "Error: " + (data.error || res.statusText);
    } else {
      s.innerText = "Saved.";
    }
  } catch (e) {
    s.innerText = "Failed to save: " + e;
  }
}

async function testRandomVideo() {
  try {
    const res = await fetch("/video_random");
    const data = await res.json();
    if (!res.ok || data.error) {
      document.getElementById("videoStatus").innerText =
        "Error: " + (data.error || res.statusText);
      return;
    }
    const url = data.url;
    const overlay = document.getElementById("videoOverlay");
    const frame = document.getElementById("videoFrame");
    frame.src = url;
    overlay.classList.remove("hidden");
  } catch (e) {
    document.getElementById("videoStatus").innerText =
      "Failed to fetch random video: " + e;
  }
}

function closeTestOverlay() {
  const overlay = document.getElementById("videoOverlay");
  const frame = document.getElementById("videoFrame");
  overlay.classList.add("hidden");
  frame.src = "";
}

document.addEventListener("DOMContentLoaded", loadVideos);
