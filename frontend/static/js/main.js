let videoModeEnabled = true;
let punishOverlayActive = false;

let headTrackingEnabled = true;
let videoAutopauseEnabled = true;

let headDebounceMs = 5000;
let stillnessMs = 15000;
let downAngleDeg = 30;
let awayAngleDeg = 35;

let lastHeadEventTime = 0;
let lastOrientation = null;
let lastMoveTime = 0;
let headViolationPending = false;

let strictOrHardcore = false;

let voiceEnabled = false;
let voicePersona = "neutral";
let lastSpokenMessage = "";

// focus popup
let focusPopupEnabled = true;
let focusDelaySec = 600;
let focusWindow = null;
let focusPopupOpened = false;
let lastSessionWasActive = false;

function speakLine(text) {
  if (!voiceEnabled) return;
  if (!("speechSynthesis" in window)) return;
  if (!text) return;
  if (text === lastSpokenMessage) return;

  lastSpokenMessage = text;

  const utter = new SpeechSynthesisUtterance(text);
  if (voicePersona === "firm") {
    utter.rate = 0.95;
    utter.pitch = 0.9;
  } else if (voicePersona === "playful") {
    utter.rate = 1.05;
    utter.pitch = 1.1;
  } else if (voicePersona === "strict") {
    utter.rate = 0.9;
    utter.pitch = 0.85;
  }

  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utter);
}

function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + ":" + (s < 10 ? "0" + s : s);
}

function setNavLocked(locked) {
  const links = document.querySelectorAll(".nav-link");
  links.forEach((a) => {
    if (locked && !a.classList.contains("nav-locked")) {
      if (!a.classList.contains("active")) {
        a.classList.add("nav-locked");
        a.title = "Disabled while a session is active.";
      }
    } else if (!locked && a.classList.contains("nav-locked")) {
      a.classList.remove("nav-locked");
      a.removeAttribute("title");
    }
  });
}

function openFocusPopupIfNeeded(elapsedSec) {
  if (!focusPopupEnabled) return;
  if (focusPopupOpened && focusWindow && !focusWindow.closed) return;

  const elapsed = elapsedSec || 0;
  if (elapsed < focusDelaySec) {
    return;
  }

  try {
    focusWindow = window.open(
      "/focus",
      "nexusFocusWindow",
      "noopener,noreferrer"
    );
    if (focusWindow) {
      focusPopupOpened = true;
      console.log("Focus popup opened.");
    } else {
      console.log("Popup blocked by browser.");
    }
  } catch (e) {
    console.log("openFocusPopup error:", e);
  }
}

async function startSession() {
  const preMin = parseInt(document.getElementById("preWait").value || "0", 10);
  const decMin = parseInt(document.getElementById("decisionHold").value || "0", 10);
  const punMin = parseInt(document.getElementById("punDelay").value || "0", 10);
  const mainMin = parseInt(document.getElementById("mainMin").value || "30", 10);
  const mainMax = parseInt(document.getElementById("mainMax").value || "120", 10);

  document.getElementById("btnStart").disabled = true;

  try {
    const payload = {
      pre_wait_sec: preMin * 60,
      decision_hold_sec: decMin * 60,
      punishment_delay_sec: punMin * 60,
      main_min_sec: mainMin * 60,
      main_max_sec: mainMax * 60,
    };
    const res = await fetch("/start_session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      alert("Error starting session: " + (data.error || res.statusText));
      document.getElementById("btnStart").disabled = false;
    } else {
      const line = "Session has begun. You don't touch the controls anymore.";
      document.getElementById("mistressText").innerText = line;
      speakLine(line);
      lastSessionWasActive = true;
    }
  } catch (e) {
    alert("Failed to start session: " + e);
    document.getElementById("btnStart").disabled = false;
  }
}

async function abortSession() {
  if (strictOrHardcore) {
    const line = "Abort is disabled in strict or hardcore mode.";
    alert(line);
    speakLine(line);
    return;
  }
  if (!confirm("Abort session? (For testing only)")) return;
  try {
    const res = await fetch("/abort_session", { method: "POST" });
    const data = await res.json();
    if (!res.ok || data.error) {
      alert("Abort refused: " + (data.error || res.statusText));
    } else {
      const line = "Session aborted.";
      document.getElementById("mistressText").innerText = line;
      speakLine(line);
      setNavLocked(false);
      if (focusWindow && !focusWindow.closed) {
        try { focusWindow.close(); } catch (e) {}
      }
      focusWindow = null;
      focusPopupOpened = false;
      lastSessionWasActive = false;
    }
  } catch (e) {
    console.log("Abort error:", e);
  }
}

async function pollSessionStatus() {
  try {
    const res = await fetch("/session_status");
    const data = await res.json();

    document.getElementById("phase").innerText = data.phase || "idle";
    document.getElementById("timeRemaining").innerText = fmtTime(
      data.remaining_sec || 0
    );
    document.getElementById("headCount").innerText =
      data.head_violation_count || 0;

    if (data.mistress_message) {
      const text = data.mistress_message;
      document.getElementById("mistressText").innerText = text;
      speakLine(text);
    }

    if (data.active) {
      document.getElementById("btnStart").disabled = true;
      setNavLocked(true);
    } else {
      document.getElementById("btnStart").disabled = false;
      setNavLocked(false);
    }

    if (data.head_thresholds) {
      const ht = data.head_thresholds;
      if (ht.down_deg) downAngleDeg = ht.down_deg;
      if (ht.away_deg) awayAngleDeg = ht.away_deg;
      if (ht.still_sec) stillnessMs = ht.still_sec * 1000;
      if (ht.debounce_ms) headDebounceMs = ht.debounce_ms;
    }

    if (data.coyote_pulse_pending) {
      console.log("Pulse flag set (generic marker).");
    }

    // focus popup behaviour
    if (data.active) {
      const elapsed = data.elapsed_since_start_sec || 0;

      focusPopupEnabled = typeof data.focus_popup_enabled === "boolean"
        ? data.focus_popup_enabled
        : focusPopupEnabled;
      focusDelaySec = typeof data.focus_delay_sec === "number"
        ? data.focus_delay_sec
        : focusDelaySec;

      openFocusPopupIfNeeded(elapsed);
      lastSessionWasActive = true;
    } else {
      if (focusWindow && !focusWindow.closed) {
        try { focusWindow.close(); } catch (e) {}
      }
      focusWindow = null;
      focusPopupOpened = false;
      lastSessionWasActive = false;
    }

    if (
      data.phase === "punishment_delay" ||
      data.phase === "lockout"
    ) {
      if (videoModeEnabled && !punishOverlayActive) {
        startPunishmentVideo();
      }
    }
  } catch (e) {
    console.log("pollSessionStatus error:", e);
  } finally {
    setTimeout(pollSessionStatus, 1000);
  }
}

async function loadVideoConfig() {
  try {
    const res = await fetch("/video_config");
    const data = await res.json();
    videoModeEnabled = !!data.video_enabled;
  } catch (e) {
    console.log("loadVideoConfig error:", e);
  }
}

async function loadHeadModeConfig() {
  try {
    const res = await fetch("/head_config");
    const data = await res.json();
    headTrackingEnabled = !!data.head_tracking_enabled;
    videoAutopauseEnabled = !!data.video_autopause_enabled;
    if (headTrackingEnabled) {
      initHeadTracking();
    }
  } catch (e) {
    console.log("loadHeadModeConfig error:", e);
  }
}

async function loadSessionConfigModes() {
  try {
    const res = await fetch("/config");
    const data = await res.json();
    strictOrHardcore = !!(data.strict_mode || data.hardcore_mode);

    voiceEnabled = !!data.voice_enabled;
    voicePersona = data.voice_persona || "neutral";

    focusPopupEnabled = typeof data.focus_popup_enabled === "boolean"
      ? data.focus_popup_enabled
      : true;
    focusDelaySec = typeof data.focus_delay_sec === "number"
      ? data.focus_delay_sec
      : 600;

    const abortBtn = document.getElementById("btnAbort");
    if (abortBtn) {
      if (strictOrHardcore) {
        abortBtn.disabled = true;
        abortBtn.textContent = "Abort disabled (strict/hardcore)";
      } else {
        abortBtn.disabled = false;
        abortBtn.textContent = "Abort (testing only)";
      }
    }
  } catch (e) {
    console.log("loadSessionConfigModes error:", e);
  }
}

async function startPunishmentVideo() {
  if (!videoModeEnabled || punishOverlayActive) return;
  try {
    const res = await fetch("/video_random");
    const data = await res.json();
    if (!res.ok || data.error) {
      console.log("No focus video:", data.error || res.statusText);
      return;
    }
    const url = data.url;
    const overlay = document.getElementById("punishOverlay");
    const frame = document.getElementById("punishFrame");
    frame.src = url;
    overlay.classList.remove("hidden");
    punishOverlayActive = true;
  } catch (e) {
    console.log("startPunishmentVideo error:", e);
  }
}

async function userTriedClosePunish() {
  try {
    const res = await fetch("/video_violation", { method: "POST" });
    const data = await res.json();
    if (res.ok && data.ok) {
      const overlay = document.getElementById("punishOverlay");
      const frame = document.getElementById("punishFrame");
      overlay.classList.add("hidden");
      frame.src = "";
      punishOverlayActive = false;
      if (data.extra_min) {
        const line = "You tried to exit. " + data.extra_min + " minutes added.";
        document.getElementById("mistressText").innerText = line;
        speakLine(line);
      }
    } else {
      console.log("video_violation error:", data.error || res.statusText);
    }
  } catch (e) {
    console.log("video_violation failed:", e);
  }
}

function initHeadTracking() {
  if (!window.DeviceOrientationEvent) {
    console.log("DeviceOrientation not supported.");
    return;
  }

  window.addEventListener("deviceorientation", (e) => {
    const now = Date.now();
    const alpha = e.alpha;
    const beta = e.beta;
    const gamma = e.gamma;

    if (lastOrientation) {
      const dAlpha = Math.abs(alpha - lastOrientation.alpha);
      const dBeta = Math.abs(beta - lastOrientation.beta);
      const dGamma = Math.abs(gamma - lastOrientation.gamma);
      if (dAlpha > 3 || dBeta > 3 || dGamma > 3) {
        lastMoveTime = now;
      }
    } else {
      lastMoveTime = now;
    }

    lastOrientation = { alpha, beta, gamma };

    if (!headTrackingEnabled) return;

    const yawDev = Math.min(Math.abs(alpha), Math.abs(alpha - 360));
    const lookingDown = beta > downAngleDeg;
    const lookingAway = yawDev > awayAngleDeg;
    const tooStill = now - lastMoveTime > stillnessMs;

    if (lookingDown || lookingAway || tooStill) {
      triggerHeadViolation(lookingDown, lookingAway, tooStill);
    }
  });
}

async function triggerHeadViolation(lookingDown, lookingAway, tooStill) {
  const now = Date.now();
  if (headViolationPending) return;
  if (now - lastHeadEventTime < headDebounceMs) return;

  headViolationPending = true;
  lastHeadEventTime = now;

  try {
    if (videoAutopauseEnabled && punishOverlayActive) {
      document.getElementById("punishOverlay").style.opacity = "0.3";
    }

    const res = await fetch("/head_violation", { method: "POST" });
    const data = await res.json();
    if (res.ok && data.ok) {
      const actions = data.actions || {};
      if (actions.message) {
        document.getElementById("mistressText").innerText = actions.message;
        speakLine(actions.message);
      }
      if (actions.switch_video && videoModeEnabled) {
        punishOverlayActive = false;
        document.getElementById("punishOverlay").classList.add("hidden");
        document.getElementById("punishFrame").src = "";
        startPunishmentVideo();
      }
    } else {
      console.log("head_violation error:", data.error || res.statusText);
    }
  } catch (e) {
    console.log("head_violation failed:", e);
  } finally {
    headViolationPending = false;
    if (videoAutopauseEnabled && punishOverlayActive) {
      document.getElementById("punishOverlay").style.opacity = "1";
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadVideoConfig();
  loadHeadModeConfig();
  loadSessionConfigModes();
  pollSessionStatus();
});
