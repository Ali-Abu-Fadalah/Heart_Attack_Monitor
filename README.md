# Heart Attack Monitor

An IoT-based health monitoring system that continuously tracks a patient's heart rate in real-time, built as a final graduate project.

## 👥 Team
This project was developed as a final graduate project by:
- **Ali Abu Fadaleh**
- **Motasem Rasem**
- **Qias Abu Sneineh**

## 📖 Overview
The Heart Attack Monitor project integrates hardware sensors and a real-time web application to provide continuous heart rate monitoring. It uses a Pulse Sensor to read beats per minute (BPM), displays the data locally on an LCD screen, and securely transmits it to a Firebase Realtime Database. The web dashboard then renders this data in real-time charts, providing immediate alerts for abnormal readings.

## 🚀 Features
- **Real-Time Data Sync:** Heart rate data is updated instantly on the web dashboard using Firebase.
- **Hardware Integration:** Reads data from a physical pulse sensor via an ESP32 microcontroller.
- **Local Display:** Immediate visual feedback via an I2C LCD screen on the device.
- **Alert System:** Visual and auditory alerts (LEDs and Buzzer) trigger locally for abnormal BPMs, and an alert banner displays on the web dashboard.
- **Interactive Dashboard:** Dynamic charts built with Chart.js to visualize the last 60 heart readings.
- **Secure Authentication:** Firebase authentication integration for secure dashboard access.

## 📂 Project Structure
- `public/`: Contains the frontend web application (HTML, CSS, JavaScript).
- `arduino/`: Contains the ESP32 code (`heart_monitor.ino`) to read the sensor and communicate with Firebase.
- `functions/`: Contains the backend Firebase Functions.

## 🛠️ Setup Instructions

### Hardware Setup
1. Open the Arduino sketch located at `arduino/heart_monitor/heart_monitor.ino`.
2. Replace the WiFi credentials placeholder (`YOUR_WIFI_SSID` & `YOUR_WIFI_PASSWORD`).
3. Replace the Firebase placeholders with your own Realtime Database URL and Secret Key.
4. Upload to your ESP32 board.

### Web Setup
1. Create a project in [Firebase Console](https://console.firebase.google.com/).
2. Enable **Authentication** and **Realtime Database**.
3. Go to `public/js/firebase.js` and update the `firebaseConfig` with your own Firebase keys.
4. Update the `.firebaserc` file with your project ID.
5. Deploy the application using Firebase CLI:
   ```bash
   npm install -g firebase-tools
   firebase deploy
   ```

## 🔒 Security
> **Note:** Sensitive configuration details (like API keys and WiFi passwords) have been replaced with placeholders in this repository to prevent the exposure of private data. Always ensure your personal keys are not committed to public version control.
