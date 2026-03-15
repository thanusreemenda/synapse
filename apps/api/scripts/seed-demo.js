import admin from "firebase-admin";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const serviceAccountPath =
  process.env.FIREBASE_SERVICE_ACCOUNT ||
  path.resolve(__dirname, "../../../synapse-1e64b-firebase-adminsdk-fbsvc-c8e9096e9a.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccountPath)
});

const db = admin.firestore();

const demoUsers = [
  {
    email: "cardio.demo@ruralhealth.ai",
    password: "DemoPass1",
    role: "Doctor",
    specialization: "Cardiology"
  },
  {
    email: "gyn.demo@ruralhealth.ai",
    password: "DemoPass1",
    role: "Doctor",
    specialization: "Gynecology"
  },
  {
    email: "general.demo@ruralhealth.ai",
    password: "DemoPass1",
    role: "Doctor",
    specialization: "General"
  },
  {
    email: "admin.demo@ruralhealth.ai",
    password: "DemoPass1",
    role: "Admin"
  },
  {
    email: "patient.demo@ruralhealth.ai",
    password: "DemoPass1",
    role: "Patient"
  }
];

const ensureUser = async (user) => {
  let record;
  try {
    record = await admin.auth().getUserByEmail(user.email);
  } catch (err) {
    if (err.code === "auth/user-not-found") {
      record = await admin.auth().createUser({
        email: user.email,
        password: user.password
      });
    } else {
      throw err;
    }
  }

  await db
    .collection("users")
    .doc(record.uid)
    .set(
      {
        role: user.role,
        email: user.email,
        specialization: user.specialization || null,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      },
      { merge: true }
    );
};

const run = async () => {
  for (const user of demoUsers) {
    await ensureUser(user);
  }
  console.log("Demo accounts seeded.");
  process.exit(0);
};

run().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
