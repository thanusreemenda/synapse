import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { GoogleGenerativeAI } from "@google/generative-ai";

const app = express();
const PORT = process.env.PORT || 8000;

dotenv.config();

const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
const genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;
const mapsApiKey = process.env.GOOGLE_MAPS_API_KEY;
const hospitalAlertUrl = process.env.HOSPITAL_ALERT_URL;
const geminiModel = process.env.GEMINI_MODEL;
let cachedModel = null;
let cachedModelAt = 0;

const listModels = async () => {
  const url = "https://generativelanguage.googleapis.com/v1beta/models";
  const res = await fetch(url, {
    headers: { "X-Goog-Api-Key": apiKey }
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ListModels failed: ${res.status} ${text}`);
  }
  const data = await res.json();
  return data?.models || [];
};

const pickModel = async () => {
  const now = Date.now();
  if (cachedModel && now - cachedModelAt < 5 * 60 * 1000) {
    return cachedModel;
  }
  const models = await listModels();
  const usable = models.find((model) =>
    (model.supportedGenerationMethods || []).includes("generateContent")
  );
  cachedModel = usable?.name?.replace("models/", "") || "gemini-1.5-pro";
  cachedModelAt = now;
  return cachedModel;
};
const twilioSid = process.env.TWILIO_ACCOUNT_SID;
const twilioToken = process.env.TWILIO_AUTH_TOKEN;
const twilioFrom = process.env.TWILIO_FROM;
const hospitalSmsTo = process.env.HOSPITAL_SMS_TO;

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (/^http:\/\/localhost:\d+$/.test(origin)) return callback(null, true);
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true
  })
);
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/triage", (req, res) => {
  const { symptoms = [] } = req.body || {};
  const normalized = new Set(
    symptoms.map((symptom) => String(symptom).toLowerCase())
  );

  const severe =
    normalized.has("chest pain") || normalized.has("breathing difficulty");

  if (severe) {
    return res.json({
      risk_level: "Emergency",
      explanation: "Chest pain or breathing difficulty detected.",
      recommendation: "Call 108 and go to the nearest hospital immediately."
    });
  }

  if (normalized.size >= 3) {
    return res.json({
      risk_level: "Urgent",
      explanation: "Multiple symptoms reported with moderate risk factors.",
      recommendation: "Visit your nearest PHC or clinic within 24 hours."
    });
  }

  return res.json({
    risk_level: "Routine",
    explanation: "Symptoms appear mild without acute warning signs.",
    recommendation: "Home care with monitoring. Seek care if symptoms worsen."
  });
});

app.post("/assistant", async (req, res) => {
  if (!genAI) {
    return res.status(500).json({
      possible_condition: "Unavailable",
      explanation: "GEMINI_API_KEY is not configured on the server."
    });
  }

  const { text = "", symptoms = [] } = req.body || {};
  if (!text && (!Array.isArray(symptoms) || symptoms.length === 0)) {
    return res.status(400).json({
      possible_condition: "Unavailable",
      explanation: "Provide symptom text or select at least one symptom."
    });
  }

  const criticalTokens = [
    "heart attack",
    "heartattack",
    "chest pain",
    "breathing difficulty",
    "shortness of breath"
  ];
  const blob = `${text} ${symptoms.join(" ")}`.toLowerCase();
  const isCritical = criticalTokens.some((token) => blob.includes(token));
  if (isCritical) {
    return res.json({
      possible_condition: "Possible cardiac emergency",
      explanation:
        "Symptoms such as chest pain or heart attack indicators can be life-threatening. Seek emergency care immediately.",
      risk_level: "Emergency"
    });
  }

  const payload = {
    symptoms,
    free_text: text
  };

  const prompt = [
    "You are a medical triage assistant. Given the user symptoms,",
    "return a JSON object with keys: possible_condition, explanation, risk_level.",
    "If symptoms indicate a dangerous condition (e.g., chest pain, heart attack, severe breathing issues),",
    "set risk_level to Emergency and advise immediate medical care.",
    "Keep the explanation short and plain language.",
    "User symptoms:",
    JSON.stringify(payload)
  ].join("\n");

  try {
    const modelName = geminiModel || (await pickModel());
    const model = genAI.getGenerativeModel({ model: modelName });
    const result = await model.generateContent(prompt);
    const textOutput = result.response.text() || "";
    const cleaned = textOutput.trim().replace(/^```json|```$/g, "").trim();
    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = {
        possible_condition: "Check results",
        explanation: cleaned.slice(0, 300),
        risk_level: "Unknown"
      };
    }
    return res.json(parsed);
  } catch (error) {
    console.error("AI error:", error?.message || error);
    return res.status(500).json({
      possible_condition: "Unavailable",
      explanation: "AI service failed to respond. Please try again."
    });
  }
});

app.post("/emergency-alert", async (req, res) => {
  const { latitude, longitude } = req.body || {};
  if (typeof latitude !== "number" || typeof longitude !== "number") {
    return res.status(400).json({ error: "Invalid coordinates." });
  }

  if (!mapsApiKey) {
    return res.status(500).json({ error: "GOOGLE_MAPS_API_KEY not configured." });
  }

  try {
    const geocodeUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${latitude},${longitude}&key=${mapsApiKey}`;
    const geocodeRes = await fetch(geocodeUrl);
    const geocodeData = await geocodeRes.json();
    const address =
      geocodeData?.results?.[0]?.formatted_address || "Unknown location";

    const mapsLink = `https://www.google.com/maps?q=${latitude},${longitude}`;
    const timestamp = new Date().toISOString();
    const hospitals = [
      { name: "City General Hospital", lat: 17.385, lng: 78.4867 },
      { name: "Metro Health Center", lat: 17.438, lng: 78.458 },
      { name: "Riverfront Medical", lat: 17.412, lng: 78.45 }
    ];
    const toRad = (value) => (value * Math.PI) / 180;
    const distanceKm = (a, b) => {
      const R = 6371;
      const dLat = toRad(b.lat - a.lat);
      const dLng = toRad(b.lng - a.lng);
      const lat1 = toRad(a.lat);
      const lat2 = toRad(b.lat);
      const hav =
        Math.sin(dLat / 2) ** 2 +
        Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
      return 2 * R * Math.asin(Math.sqrt(hav));
    };
    const nearest = hospitals
      .map((h) => ({
        ...h,
        distanceKm: distanceKm({ lat: latitude, lng: longitude }, h)
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm)[0];
    const payload = {
      message: "Emergency patient location",
      address,
      mapsLink,
      timestamp,
      hospital: nearest?.name || "Nearest hospital",
      hospitalLocation: nearest
        ? `https://www.google.com/maps?q=${nearest.lat},${nearest.lng}`
        : null
    };

    if (hospitalAlertUrl) {
      await fetch(hospitalAlertUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    }

    if (twilioSid && twilioToken && twilioFrom && hospitalSmsTo) {
      try {
        const twilioModule = await import("twilio");
        const twilioClient = twilioModule.default(twilioSid, twilioToken);
        const smsBody = [
          "Emergency Patient Alert",
          "",
          "Patient Location:",
          address,
          "",
          "Google Maps:",
          mapsLink,
          "",
          "Please respond immediately."
        ].join("\n");

        await twilioClient.messages.create({
          from: twilioFrom,
          to: hospitalSmsTo,
          body: smsBody
        });
      } catch (smsError) {
        console.warn("SMS not sent (twilio missing or error):", smsError);
      }
    } else if (!hospitalAlertUrl) {
      // Fallback: log when no outbound channel is configured.
      console.warn("No hospital alert channel configured. Payload:", payload);
    }

    return res.json({
      status: "sent",
      payload
    });
  } catch (error) {
    console.error("Emergency alert error:", error?.message || error);
    return res.status(500).json({ error: "Failed to send emergency alert." });
  }
});

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`API listening on http://localhost:${PORT}`);
});
