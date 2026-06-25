#include <time.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <PulseSensorPlayground.h>

// =============== WIFI ===============
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";

// =============== FIREBASE RTDB ===============
const char* RTDB_BASE_URL = "https://YOUR_DATABASE_NAME.firebasedatabase.app";
const char* DEVICE_ID = "esp32_01"; // Keep this or set to your device identifier
const char* DEVICE_KEY = "YOUR_SECRET_DEVICE_KEY";

// =============== ALERT PINS ===============
#define RED_LED_PIN    25
#define GREEN_LED_PIN  26
#define BUZZER_PIN     27

// =============== LCD ===============
LiquidCrystal_I2C lcd(0x27, 16, 2);

// =============== PULSE SENSOR ===============
const int PULSE_INPUT_PIN = 34;
int PULSE_THRESHOLD = 550;
PulseSensorPlayground pulseSensor;

// =============== TIMING / STATE ===============
unsigned long lastSendMs = 0;
const unsigned long sendIntervalMs = 1000;

unsigned long lastBeatSeenMs = 0;
const unsigned long noBeatTimeoutMs = 3000;

int lastBpm = 0;

// =============== TIME SYNC STATE ===============
bool timeSynced = false;
unsigned long lastTimeRetryMs = 0;
const unsigned long timeRetryIntervalMs = 15000; // retry every 15s if not synced

static const time_t VALID_EPOCH_MIN = 1700000000; // late 2023

void connectWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  Serial.print("Connecting to WiFi: ");
  Serial.println(WIFI_SSID);

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Connecting WiFi");

  int dots = 0;
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
    lcd.setCursor(dots % 16, 1);
    lcd.print(".");
    dots++;
  }

  Serial.println();
  Serial.print("WiFi connected. IP: ");
  Serial.println(WiFi.localIP());

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("WiFi Connected");
  delay(900);
}

bool trySyncTimeNTP(int maxTries) {
  // UTC (website formats locally)
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");

  time_t nowSec = 0;

  Serial.print("Syncing NTP time");
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Syncing Time");

  for (int i = 0; i < maxTries; i++) {
    time(&nowSec);
    delay(500);
    Serial.print(".");
    lcd.setCursor(i % 16, 1);
    lcd.print(".");
    if (nowSec >= VALID_EPOCH_MIN) break;
  }

  Serial.println();
  Serial.print("Epoch now: ");
  Serial.println((long)nowSec);

  timeSynced = (nowSec >= VALID_EPOCH_MIN);

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(timeSynced ? "Time Synced" : "Time Not Synced");
  delay(800);

  return timeSynced;
}

uint64_t nowEpochMs() {
  time_t nowSec = 0;
  time(&nowSec);
  return (uint64_t)nowSec * 1000ULL;
}

void handleAlerts(int bpmValue) {
  if (bpmValue < 60 || bpmValue > 120) {
    digitalWrite(RED_LED_PIN, HIGH);
    digitalWrite(GREEN_LED_PIN, LOW);
    digitalWrite(BUZZER_PIN, HIGH);
  } else {
    digitalWrite(RED_LED_PIN, LOW);
    digitalWrite(GREEN_LED_PIN, HIGH);
    digitalWrite(BUZZER_PIN, LOW);
  }
}

bool sendToFirebase(int bpmValue, uint64_t tsMs) {
  if (WiFi.status() != WL_CONNECTED) return false;

  HTTPClient http;

  String url = String(RTDB_BASE_URL) +
               "/deviceData/" + DEVICE_ID +
               "/heartData.json";

  String payload = "{";
  payload += "\"bpm\":" + String(bpmValue) + ",";
  payload += "\"timestamp\":" + String((unsigned long long)tsMs) + ",";
  payload += "\"isRandom\":false,";
  payload += "\"source\":\"esp32\",";
  payload += "\"key\":\"" + String(DEVICE_KEY) + "\"";
  payload += "}";

  http.begin(url);
  http.addHeader("Content-Type", "application/json");

  int code = http.POST(payload);
  String resp = http.getString();
  http.end();

  Serial.print("Firebase POST code: ");
  Serial.println(code);

  if (code >= 200 && code < 300) return true;

  Serial.print("Error response: ");
  Serial.println(resp);
  return false;
}

void setupPulseSensor() {
  analogReadResolution(12);
  analogSetAttenuation(ADC_11db);

  pulseSensor.analogInput(PULSE_INPUT_PIN);
  pulseSensor.setThreshold(PULSE_THRESHOLD);

  if (!pulseSensor.begin()) {
    Serial.println("PulseSensor init failed!");
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("Pulse init FAIL");
    delay(1500);
  } else {
    Serial.println("PulseSensor started.");
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("Pulse Sensor OK");
    delay(900);
  }
}

void setup() {
  Serial.begin(115200);

  pinMode(RED_LED_PIN, OUTPUT);
  pinMode(GREEN_LED_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);

  digitalWrite(RED_LED_PIN, LOW);
  digitalWrite(GREEN_LED_PIN, LOW);
  digitalWrite(BUZZER_PIN, LOW);

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Heart Monitor");
  delay(1200);
  lcd.clear();

  connectWiFi();
  trySyncTimeNTP(30);     // initial sync (same behavior but now stored in timeSynced)
  setupPulseSensor();

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Reading Sensor");
  lcd.setCursor(0, 1);
  lcd.print("Place finger...");
  delay(900);

  lastBeatSeenMs = millis();
  lastTimeRetryMs = millis();
}

void loop() {
  // If time isn't synced, retry sometimes (and don't send bad timestamps)
  if (!timeSynced && (millis() - lastTimeRetryMs >= timeRetryIntervalMs)) {
    lastTimeRetryMs = millis();
    trySyncTimeNTP(10);
  }

  // Detect beats
  if (pulseSensor.sawStartOfBeat()) {
    int bpm = pulseSensor.getBeatsPerMinute();

    if (bpm >= 35 && bpm <= 220) {
      lastBpm = bpm;
      lastBeatSeenMs = millis();

      Serial.print("Beat! BPM: ");
      Serial.println(lastBpm);

      lcd.setCursor(0, 0);
      lcd.print("BPM: ");
      lcd.print(lastBpm);
      lcd.print("    ");

      lcd.setCursor(0, 1);
      lcd.print("Detecting...   ");

      handleAlerts(lastBpm);
    }
  }

  // No beat timeout
  if (millis() - lastBeatSeenMs > noBeatTimeoutMs) {
    digitalWrite(RED_LED_PIN, LOW);
    digitalWrite(GREEN_LED_PIN, LOW);
    digitalWrite(BUZZER_PIN, LOW);

    lcd.setCursor(0, 0);
    lcd.print("BPM: --        ");
    lcd.setCursor(0, 1);
    lcd.print("Place finger   ");
  }

  bool hasRecentBeat = (millis() - lastBeatSeenMs) <= noBeatTimeoutMs;

  // Send only if: recent beat + valid bpm + timeSynced + interval ok
  if (hasRecentBeat && lastBpm > 0 && timeSynced && (millis() - lastSendMs >= sendIntervalMs)) {
    lastSendMs = millis();

    uint64_t ts = nowEpochMs();
    bool ok = sendToFirebase(lastBpm, ts);

    lcd.setCursor(0, 1);
    lcd.print(ok ? "Sent to Firebase " : "Send Failed      ");

    Serial.print("Sent BPM: ");
    Serial.print(lastBpm);
    Serial.print(" | ts(ms): ");
    Serial.print((unsigned long long)ts);
    Serial.print(" | ok: ");
    Serial.println(ok ? "YES" : "NO");
  }

  // If time not synced, show it on LCD sometimes
  if (!timeSynced) {
    lcd.setCursor(0, 1);
    lcd.print("Time not synced ");
  }
}
