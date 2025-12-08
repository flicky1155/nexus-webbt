let focusActive = true;
let focusStatusEl = null;
let focusFrame = null;

let sessionStillActive = false;
let focusPopupEnabled = true;
let focusDelaySec = 600;

let lastVideoUrl = null;

// head tracking config – these get updated from /session_status.thresholds
let headTrackingEnabled = true;
let downAngleDeg = 30;
let awayAngleDeg = 35;
let stillnessMs = 15000;
let headDebounceMs = 5000;

let lastOrientation = null;
let lastMoveTime = 0;
let lastHeadEventTime = 0;
let headViolationPending = false;

// XR state
let xrSession = null;
let xrRefSpace = null;

function setStatus(msg) {
  if (!focusStatusEl) return;
  focusStatusEl.textContent = msg;
}

async function fetchRandomVideo() {
  try {
    const res = await fetch("/video_random");
    const data = await res.json();
    if (!res.ok || data.error) {
      setStatus("No video configured: " + (data.error || res.statusText));
      return null;
    }
    return data.url;
  } catch (e) {
    setStatus("Failed to load video: " + e);
    return null;
  }
}

async function ensureVideoPlaying() {
  if (!focusActive || !sessionStillActive) return;
  try {
    if (!lastVideoUrl) {
      const url = await fetchRandomVideo();
      if (!url) return;
      lastVideoUrl = url;
      focusFrame.src = url;
      setStatus("Playing focus video.");
    }
  } catch (e) {
    console.log("ensureVideoPlaying error:", e);
  }
}

async function rotateVideoIfNeeded() {
  if (!focusActive || !sessionStillActive) return;
  try {
    const url = await fetchRandomVideo();
    if (!url) return;
    lastVideoUrl = url;
    focusFrame.src = url;
    setStatus("Switched to a new focus clip.");
  } catch (e) {
    console.log("rotateVideoIfNeeded error:", e);
  }
}

async function pollSession() {
  if (!focusActive) return;

  try {
    const res = await fetch("/session_status");
    const data = await res.json();

    sessionStillActive = !!data.active;

    if (!sessionStillActive) {
      setStatus("Session finished or not active. Closing…");
      setTimeout(() => {
        try { window.close(); } catch (e) {}
      }, 1500);
      return;
    }

    if (data.head_thresholds) {
      const ht = data.head_thresholds;
      if (ht.down_deg) downAngleDeg = ht.down_deg;
      if (ht.away_deg) awayAngleDeg = ht.away_deg;
      if (ht.still_sec) stillnessMs = ht.still_sec * 1000;
      if (ht.debounce_ms) headDebounceMs = ht.debounce_ms;
    }

    if (typeof data.focus_popup_enabled === "boolean") {
      focusPopupEnabled = data.focus_popup_enabled;
    }
    if (typeof data.focus_delay_sec === "number") {
      focusDelaySec = data.focus_delay_sec;
    }

    const phase = data.phase || "unknown";
    const rem = data.remaining_sec || 0;
    const elapsed = data.elapsed_since_start_sec || 0;

    setStatus(
      `Phase: ${phase} | Remaining: ${Math.floor(rem/60)}m `
      + `${rem%60}s | Elapsed: ${Math.floor(elapsed/60)}m`
    );

    if (elapsed < focusDelaySec) {
      setStatus(
        `Focus window armed. Video starts after delay `
        + `(${Math.floor((focusDelaySec - elapsed)/60)}m left).`
      );
      return;
    }

    await ensureVideoPlaying();
  } catch (e) {
    console.log("pollSession error:", e);
    setStatus("Error talking to Nexus backend.");
  } finally {
    if (focusActive) {
      setTimeout(pollSession, 1000);
    }
  }
}

// ------------ HEAD TRACKING (DeviceOrientation) ------------

function initDeviceOrientation() {
  if (!window.DeviceOrientationEvent) {
    console.log("DeviceOrientation not supported in focus window.");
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

    const yawDev = Math.min(Math.abs(alpha), Math.abs(alpha - 360));
    const lookingDown = beta > downAngleDeg;
    const lookingAway = yawDev > awayAngleDeg;
    const tooStill = now - lastMoveTime > stillnessMs;

    if (lookingDown || lookingAway || tooStill) {
      triggerHeadViolation(lookingDown, lookingAway, tooStill);
    }
  });
}

// ------------ HEAD TRACKING (WebXR hybrid) ------------

async function enableXRTracking() {
  if (!navigator.xr) {
    alert("WebXR not available; using basic head tracking only.");
    return;
  }

  try {
    const supported = await navigator.xr.isSessionSupported("immersive-vr");
    if (!supported) {
      alert("VR session not supported here; falling back to basic tracking.");
      return;
    }

    xrSession = await navigator.xr.requestSession("immersive-vr", {
      requiredFeatures: ["local-floor"],
      optionalFeatures: ["bounded-floor", "hand-tracking"]
    });

    xrRefSpace = await xrSession.requestReferenceSpace("local-floor");

    xrSession.addEventListener("end", () => {
      xrSession = null;
      xrRefSpace = null;
      setStatus("XR session ended; basic tracking continues.");
    });

    setStatus("XR VR tracking enabled.");
    xrSession.requestAnimationFrame(onXRFrame);
  } catch (e) {
    console.log("enableXRTracking error:", e);
    alert("Failed to start VR tracking; using basic tracking instead.");
  }
}

function onXRFrame(time, frame) {
  if (!xrSession || !xrRefSpace) return;

  const pose = frame.getViewerPose(xrRefSpace);
  if (pose) {
    const now = performance.now();
    const transform = pose.transform;
    const orientation = transform.orientation;
    const qx = orientation.x;
    const qy = orientation.y;
    const qz = orientation.z;
    const qw = orientation.w;

    const sinPitch = 2 * (qw * qx + qy * qz);
    const cosPitch = 1 - 2 * (qx * qx + qy * qy);
    const pitch = Math.atan2(sinPitch, cosPitch) * 180 / Math.PI;

    const sinYaw = 2 * (qw * qy - qz * qx);
    const yaw = Math.asin(Math.max(-1, Math.min(1, sinYaw))) * 180 / Math.PI;

    const lookingDown = pitch > downAngleDeg;
    const lookingAway = Math.abs(yaw) > awayAngleDeg;

    if (!lastMoveTime) {
      lastMoveTime = now;
    } else {
      lastMoveTime = now;
    }

    const tooStill = (now - lastMoveTime) > stillnessMs;

    if (lookingDown || lookingAway || tooStill) {
      triggerHeadViolation(lookingDown, lookingAway, tooStill);
    }
  }

  if (xrSession) {
    xrSession.requestAnimationFrame(onXRFrame);
  }
}

// ------------ sending head violations ------------

async function triggerHeadViolation(lookingDown, lookingAway, tooStill) {
  const now = Date.now();
  if (headViolationPending) return;
  if (now - lastHeadEventTime < headDebounceMs) return;

  headViolationPending = true;
  lastHeadEventTime = now;

  try {
    const res = await fetch("/head_violation", { method: "POST" });
    const data = await res.json();
    if (res.ok && data.ok) {
      console.log("Head violation handled:", data.actions);
    } else {
      console.log("head_violation error:", data.error || res.statusText);
    }
  } catch (e) {
    console.log("head_violation failed:", e);
  } finally {
    headViolationPending = false;
  }
}

// ------------ boot ------------

document.addEventListener("DOMContentLoaded", () => {
  focusStatusEl = document.getElementById("focusStatus");
  focusFrame = document.getElementById("focusFrame");

  initDeviceOrientation();
  pollSession();

  setInterval(rotateVideoIfNeeded, 10 * 60 * 1000);

  const btnXR = document.getElementById("btnXR");
  btnXR.addEventListener("click", () => {
    enableXRTracking();
  });
});
