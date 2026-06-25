const admin = require("firebase-admin");
const twilio = require("twilio");

const { onValueCreated } = require("firebase-functions/v2/database");
const { setGlobalOptions } = require("firebase-functions/v2");
const { defineSecret } = require("firebase-functions/params");

admin.initializeApp();
setGlobalOptions({ maxInstances: 10 });

const TWILIO_SID = defineSecret("TWILIO_SID");
const TWILIO_TOKEN = defineSecret("TWILIO_TOKEN");
const TWILIO_PHONE = defineSecret("TWILIO_PHONE");

const MIN_BPM = 60;
const MAX_BPM = 120;

const COOLDOWN = 5 * 60 * 1000; // 5 min anti-spam
const WINDOW_MS = 20 * 1000;    // 20 sec window
const REQUIRED_ABNORMAL = 3;    // must repeat 3 times

function fill(t, v) {
  return t
    .replaceAll("{bpm}", String(v.bpm))
    .replaceAll("{status}", v.status)
    .replaceAll("{time}", v.time)
    .replaceAll("{deviceId}", v.deviceId);
}

exports.sendHeartAlert = onValueCreated(
  {
    ref: "/deviceData/{deviceId}/heartData/{pushId}",
    region: "europe-west1",
    database: "heartattackmonitor-default-rtdb",
    secrets: [TWILIO_SID, TWILIO_TOKEN, TWILIO_PHONE],
  },
  async (event) => {
    const deviceId = event.params.deviceId;
    const d = event.data.val();

    console.log("🔥 TRIGGER", { deviceId, pushId: event.params.pushId });

    if (!d) {
      console.log("⛔ No data");
      return;
    }

    if (typeof d.bpm !== "number") {
      console.log("⛔ bpm missing/not number", d);
      return;
    }

    // real-only
    if (d.isRandom === true) {
      console.log("⛔ isRandom=true (ignored)");
      return;
    }
    if (d.source && d.source !== "esp32") {
      console.log("⛔ source not esp32 (ignored):", d.source);
      return;
    }

    const bpm = d.bpm;
    const isAbnormal = bpm < MIN_BPM || bpm > MAX_BPM;

    console.log("BPM check:", { bpm, isAbnormal });

    if (!isAbnormal) {
      console.log("✅ Normal => no SMS");
      return;
    }

    // Read config
    const [phoneSnap, templateSnap] = await Promise.all([
      admin.database().ref(`/deviceData/${deviceId}/emergencyPhone`).get(),
      admin.database().ref(`/deviceData/${deviceId}/smsTemplate`).get(),
    ]);

    const phone = phoneSnap.val();
    const template = templateSnap.val() || "ALERT BPM={bpm} Status={status} Time={time}";

    console.log("Config loaded:", {
      hasPhone: !!phone,
      hasTemplate: !!templateSnap.val(),
      phonePreview: phone ? phone.slice(0, 4) + "***" + phone.slice(-2) : null
    });

    if (!phone) {
      console.log("⛔ emergencyPhone missing => cannot send");
      return;
    }

    // Anti-spam state
    const stateRef = admin.database().ref(`/alertState/${deviceId}`);
    const stateSnap = await stateRef.get();
    const state = stateSnap.exists() ? stateSnap.val() : {};

    const now = Date.now();
    const lastSent = state.lastSent || 0;

    if (now - lastSent < COOLDOWN) {
      console.log("⛔ Cooldown active", { secondsLeft: Math.ceil((COOLDOWN - (now - lastSent)) / 1000) });
      return;
    }

    let windowStart = state.windowStart || now;
    let abnormalCount = state.abnormalCount || 0;

    if (now - windowStart > WINDOW_MS) {
      windowStart = now;
      abnormalCount = 0;
    }

    abnormalCount += 1;
    await stateRef.update({ windowStart, abnormalCount });

    console.log("Abnormal counter:", { abnormalCount, required: REQUIRED_ABNORMAL });

    if (abnormalCount < REQUIRED_ABNORMAL) {
      console.log("⛔ Not enough abnormal repeats yet");
      return;
    }

    const msg = fill(template, {
      bpm,
      status: bpm < MIN_BPM ? "LOW" : "HIGH",
      time: new Date().toLocaleString("en-GB", { timeZone: "Asia/Amman" }),
      deviceId,
    });

    
    console.log("Twilio ready:", {
      sidPrefix: (TWILIO_SID.value() || "").slice(0, 2),
      from: TWILIO_PHONE.value(),
      toPreview: phone.slice(0, 4) + "***" + phone.slice(-2)
    });

    try {
      const client = twilio(TWILIO_SID.value(), TWILIO_TOKEN.value());

      console.log("📩 SENDING SMS...");
      const res = await client.messages.create({
        body: msg,
        from: TWILIO_PHONE.value(),
        to: phone,
      });

      console.log("✅ SMS SENT", { sid: res.sid });

      await stateRef.set({ lastSent: now, windowStart: now, abnormalCount: 0 });
    } catch (err) {
      console.error("❌ TWILIO ERROR", {
        message: err?.message || String(err),
        code: err?.code || null,
        moreInfo: err?.moreInfo || null
      });
    }
  }
);
