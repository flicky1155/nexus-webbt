async function loadBridgeConfig() {
  try {
    const res = await fetch("/bridge_config");
    const data = await res.json();
    document.getElementById("chkBridgeEnabled").checked =
      !!data.external_bridge_enabled;
    document.getElementById("bridgeUrl").value =
      data.external_bridge_url || "";
    document.getElementById("bridgeStatus").innerText =
      "Bridge config loaded.";
  } catch (e) {
    document.getElementById("bridgeStatus").innerText =
      "Failed to load bridge config: " + e;
  }
}

async function saveBridgeConfig() {
  const enabled = document.getElementById("chkBridgeEnabled").checked;
  const url = document.getElementById("bridgeUrl").value.trim();
  const s = document.getElementById("bridgeStatus");
  s.innerText = "Saving…";
  try {
    const res = await fetch("/bridge_config", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({
        external_bridge_enabled: enabled,
        external_bridge_url: url
      })
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      s.innerText = "Error: " + (data.error || res.statusText);
    } else {
      s.innerText = "Bridge settings saved.";
    }
  } catch (e) {
    s.innerText = "Failed to save bridge settings: " + e;
  }
}

async function testBridge() {
  const s = document.getElementById("bridgeStatus");
  s.innerText = "Sending test event…";
  try {
    const res = await fetch("/bridge_test", { method: "POST" });
    const data = await res.json();
    if (!res.ok || data.error) {
      s.innerText = "Bridge test failed: " + (data.error || res.statusText);
    } else {
      s.innerText = "Bridge test sent.";
    }
  } catch (e) {
    s.innerText = "Bridge test error: " + e;
  }
}

document.addEventListener("DOMContentLoaded", loadBridgeConfig);
