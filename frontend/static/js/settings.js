async function loadSettingsInitial() {
  try {
    const cfgRes = await fetch("/config");
    const cfg = await cfgRes.json();

    document.getElementById("esp32Url").value = cfg.esp32_url || "";
    document.getElementById("unlockPulse").value = cfg.unlock_pulse_sec || 30;
    document.getElementById("esp32Status").innerText =
      "Current: " + (cfg.esp32_url || "not set") +
      " | Unlock pulse: " + (cfg.unlock_pulse_sec || 30) + "s";

    document.getElementById("chkStrictMode").checked = !!cfg.strict_mode;
    document.getElementById("chkHardcoreMode").checked = !!cfg.hardcore_mode;
    document.getElementById("chkLockTo7").checked = !!cfg.lock_to_7am;

    document.getElementById("chkVoiceEnabled").checked = !!cfg.voice_enabled;
    document.getElementById("voicePersona").value = cfg.voice_persona || "neutral";

    document.getElementById("chkFocusPopupEnabled").checked =
      !!cfg.focus_popup_enabled;
    document.getElementById("focusDelayMin").value =
      (cfg.focus_delay_sec || 600) / 60;
  } catch (e) {
    document.getElementById("esp32Status").innerText =
      "Failed to load ESP32/config: " + e;
  }

  try {
    const headRes = await fetch("/head_config");
    const data = await headRes.json();

    document.getElementById("chkHeadTrack").checked = !!data.head_tracking_enabled;
    document.getElementById("chkVideoAutopause").checked = !!data.video_autopause_enabled;
    document.getElementById("chkMistressControl").checked = !!data.head_mistress_control;

    document.getElementById("minDown").value = data.head_user_min_down_deg;
    document.getElementById("maxDown").value = data.head_user_max_down_deg;
    document.getElementById("minAway").value = data.head_user_min_away_deg;
    document.getElementById("maxAway").value = data.head_user_max_away_deg;
    document.getElementById("minStill").value = data.head_user_min_still_sec;
    document.getElementById("maxStill").value = data.head_user_max_still_sec;
    document.getElementById("minDebounce").value = data.head_user_min_debounce_ms;
    document.getElementById("maxDebounce").value = data.head_user_max_debounce_ms;

    document.getElementById("headCfgStatus").innerText =
      "Loaded behaviour settings.";
  } catch (e) {
    document.getElementById("headCfgStatus").innerText =
      "Failed to load behaviour settings: " + e;
  }
}

async function saveEsp32() {
  const url = document.getElementById("esp32Url").value.trim();
  const pulse = parseInt(document.getElementById("unlockPulse").value || "30", 10);
  const s = document.getElementById("esp32Status");
  s.innerText = "Saving…";
  try {
    const res = await fetch("/config", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({
        esp32_url: url,
        unlock_pulse_sec: pulse
      })
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      s.innerText = "Error: " + (data.error || res.statusText);
    } else {
      s.innerText = "Saved. URL: " + data.config.esp32_url +
        " | Unlock pulse: " + data.config.unlock_pulse_sec + "s";
    }
  } catch (e) {
    s.innerText = "Failed to save ESP32 config: " + e;
  }
}

async function testLock() {
  const s = document.getElementById("esp32Status");
  s.innerText = "Sending LOCK…";
  try {
    const res = await fetch("/test_lock", { method: "POST" });
    const data = await res.json();
    s.innerText = data.ok ? "Lock fired successfully." : "Lock FAILED.";
  } catch (e) {
    s.innerText = "Error firing lock: " + e;
  }
}

async function testUnlock() {
  const s = document.getElementById("esp32Status");
  s.innerText = "Sending UNLOCK pulse…";
  try {
    const res = await fetch("/test_unlock", { method: "POST" });
    const data = await res.json();
    s.innerText = data.ok ? "Unlock pulse sent." : "Unlock FAILED.";
  } catch (e) {
    s.innerText = "Error firing unlock: " + e;
  }
}

async function saveHeadConfig() {
  const s = document.getElementById("headCfgStatus");
  s.innerText = "Saving…";
  try {
    const payload = {
      head_tracking_enabled: document.getElementById("chkHeadTrack").checked,
      video_autopause_enabled: document.getElementById("chkVideoAutopause").checked,
      head_mistress_control: document.getElementById("chkMistressControl").checked,
      head_user_min_down_deg: document.getElementById("minDown").value,
      head_user_max_down_deg: document.getElementById("maxDown").value,
      head_user_min_away_deg: document.getElementById("minAway").value,
      head_user_max_away_deg: document.getElementById("maxAway").value,
      head_user_min_still_sec: document.getElementById("minStill").value,
      head_user_max_still_sec: document.getElementById("maxStill").value,
      head_user_min_debounce_ms: document.getElementById("minDebounce").value,
      head_user_max_debounce_ms: document.getElementById("maxDebounce").value,
    };

    const res = await fetch("/head_config", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      s.innerText = "Error saving: " + (data.error || res.statusText);
    } else {
      s.innerText = "Behaviour settings saved.";
    }
  } catch (e) {
    s.innerText = "Failed to save behaviour: " + e;
  }
}

async function saveModes() {
  const s = document.getElementById("headCfgStatus");
  s.innerText = "Saving modes…";
  try {
    const payload = {
      strict_mode: document.getElementById("chkStrictMode").checked,
      hardcore_mode: document.getElementById("chkHardcoreMode").checked,
      lock_to_7am: document.getElementById("chkLockTo7").checked,
    };
    const res = await fetch("/config", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      s.innerText = "Error saving modes: " + (data.error || res.statusText);
    } else {
      s.innerText = "Modes saved.";
    }
  } catch (e) {
    s.innerText = "Failed to save modes: " + e;
  }
}

async function saveVoiceConfig() {
  const enabled = document.getElementById("chkVoiceEnabled").checked;
  const persona = document.getElementById("voicePersona").value;
  const s = document.getElementById("voiceStatus");
  s.innerText = "Saving…";
  try {
    const res = await fetch("/config", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({
        voice_enabled: enabled,
        voice_persona: persona
      })
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      s.innerText = "Error: " + (data.error || res.statusText);
    } else {
      s.innerText = "Voice settings saved.";
    }
  } catch (e) {
    s.innerText = "Failed to save voice settings: " + e;
  }
}

function testVoice() {
  const enabled = document.getElementById("chkVoiceEnabled").checked;
  const persona = document.getElementById("voicePersona").value;
  const s = document.getElementById("voiceStatus");
  s.innerText = "Speaking test line (if supported)…";

  if (!('speechSynthesis' in window)) {
    s.innerText = "This browser does not support speechSynthesis.";
    return;
  }
  if (!enabled) {
    s.innerText = "Enable voice first, then try again.";
    return;
  }

  let line = "This is a test line from Nexus.";
  if (persona === "firm") {
    line = "Test message. Focus, and listen carefully.";
  } else if (persona === "playful") {
    line = "Just checking your speakers are awake.";
  } else if (persona === "strict") {
    line = "Test message. No excuses about not hearing me later.";
  }

  const utter = new SpeechSynthesisUtterance(line);
  if (persona === "firm") {
    utter.rate = 0.95;
    utter.pitch = 0.9;
  } else if (persona === "playful") {
    utter.rate = 1.05;
    utter.pitch = 1.1;
  } else if (persona === "strict") {
    utter.rate = 0.9;
    utter.pitch = 0.85;
  }

  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utter);
}

async function saveFocusConfig() {
  const enabled = document.getElementById("chkFocusPopupEnabled").checked;
  const delayMin = parseInt(
    document.getElementById("focusDelayMin").value || "10",
    10
  );
  const s = document.getElementById("focusCfgStatus");
  s.innerText = "Saving…";

  const delaySec = Math.max(0, delayMin) * 60;

  try {
    const res = await fetch("/config", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({
        focus_popup_enabled: enabled,
        focus_delay_sec: delaySec
      })
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      s.innerText = "Error: " + (data.error || res.statusText);
    } else {
      s.innerText = "Focus popup settings saved.";
    }
  } catch (e) {
    s.innerText = "Failed to save focus popup settings: " + e;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadSettingsInitial();
});
