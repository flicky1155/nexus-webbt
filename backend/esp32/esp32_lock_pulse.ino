#include <WiFi.h>
#include <WebServer.h>

/*
  Fail-secure lock behaviour:
  - No power  = locked
  - Power ON  = unlock (coil energised, lock opens)
  This sketch exposes:
    /lock              -> ensure coil OFF (stays locked)
    /unlock?secs=30    -> energise coil for N seconds then OFF
*/

const char* ssid     = "YOUR_WIFI_NAME";
const char* password = "YOUR_WIFI_PASSWORD";

const int relayPin = 4;

// Default unlock pulse (seconds)
const int DEFAULT_PULSE_SECS = 30;

WebServer server(80);

bool coilOn = false;
unsigned long coilOffAt = 0;

// Helper: turn coil ON (unlock)
void coilOnFunc(unsigned long pulseMs) {
  digitalWrite(relayPin, LOW);   // LOW = ON for most relay modules
  coilOn = true;
  coilOffAt = millis() + pulseMs;
  Serial.printf("Coil ON for %lu ms\n", pulseMs);
}

// Helper: turn coil OFF (lock)
void coilOffFunc() {
  digitalWrite(relayPin, HIGH);  // HIGH = OFF
  coilOn = false;
  coilOffAt = 0;
  Serial.println("Coil OFF");
}

void handleRoot() {
  server.send(200, "text/plain",
    "ESP32 Lock Pulse\n"
    "Endpoints:\n"
    "  /lock             -> ensure coil OFF (locked)\n"
    "  /unlock?secs=30   -> unlock pulse in seconds\n"
  );
}

void handleLock() {
  coilOffFunc();
  server.send(200, "text/plain", "lock: coil off");
}

void handleUnlock() {
  int secs = DEFAULT_PULSE_SECS;
  if (server.hasArg("secs")) {
    int v = server.arg("secs").toInt();
    if (v > 0 && v <= 300) { // cap at 5 minutes just in case
      secs = v;
    }
  }
  unsigned long pulseMs = (unsigned long)secs * 1000UL;
  coilOnFunc(pulseMs);
  String msg = "unlock: coil on for " + String(secs) + " seconds";
  server.send(200, "text/plain", msg);
}

void setup() {
  Serial.begin(115200);
  delay(800);

  pinMode(relayPin, OUTPUT);
  digitalWrite(relayPin, HIGH); // start OFF (locked)

  Serial.println("\nConnecting to WiFi...");
  WiFi.begin(ssid, password);

  while (WiFi.status() != WL_CONNECTED) {
    Serial.print(".");
    delay(400);
  }

  Serial.println("\nWiFi connected.");
  Serial.print("IP Address: ");
  Serial.println(WiFi.localIP());

  server.on("/", handleRoot);
  server.on("/lock", handleLock);
  server.on("/unlock", handleUnlock);

  server.begin();
  Serial.println("HTTP server started.");
}

void loop() {
  server.handleClient();

  if (coilOn && coilOffAt > 0) {
    unsigned long now = millis();
    if (now >= coilOffAt) {
      Serial.println("Pulse time elapsed, switching coil OFF.");
      coilOffFunc();
    }
  }
}
