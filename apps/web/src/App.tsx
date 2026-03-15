
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState
} from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  NavLink,
  Outlet,
  useNavigate
} from "react-router-dom";
import {
  createUserWithEmailAndPassword,
  inMemoryPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  type User
} from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  limit,
  where
} from "firebase/firestore";
import { auth, db } from "./lib/firebase";

type Role = "Patient" | "Doctor" | "Admin";

type Tab = { label: string; to: string };

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";
const MOCK_MODE = false;

type AuthState = {
  user: User | null;
  role: Role | null;
  loading: boolean;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  user: null,
  role: null,
  loading: true,
  logout: async () => {}
});

type ToastState = { message: string; kind?: "info" | "success" | "error" };
type ToastContextState = {
  toast: ToastState | null;
  showToast: (message: string, kind?: ToastState["kind"]) => void;
  clearToast: () => void;
};

const ToastContext = createContext<ToastContextState>({
  toast: null,
  showToast: () => {},
  clearToast: () => {}
});

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognition;
    webkitSpeechRecognition?: new () => SpeechRecognition;
  }
}

type SpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionEvent = {
  results: { 0: { 0: { transcript: string } } }[];
};

type SpeechRecognitionErrorEvent = {
  error: string;
};

const patientTabs: Tab[] = [
  { label: "Assistant", to: "/patient/assistant" },
  { label: "Records", to: "/patient/records" },
  { label: "Consent", to: "/patient/consent" },
  { label: "Lab Auditor", to: "/patient/lab" }
];

const doctorTabs: Tab[] = [
  { label: "Dashboard", to: "/doctor/dashboard" },
  { label: "Patient Record", to: "/doctor/record" },
  { label: "Consultation", to: "/doctor/consultation" },
  { label: "Prescription", to: "/doctor/prescription" }
];

const adminTabs: Tab[] = [
  { label: "Admin Dashboard", to: "/admin/dashboard" },
  { label: "Patient Management", to: "/admin/patients" },
  { label: "Doctor Management", to: "/admin/doctors" },
  { label: "AI Diagnosis Monitor", to: "/admin/ai-monitor" },
  { label: "Emergency Monitoring", to: "/admin/emergency" }
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    // Avoid IndexedDB persistence errors by using in-memory auth persistence.
    setPersistence(auth, inMemoryPersistence).catch(() => {});
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setLoading(true);
      setUser(firebaseUser);
      if (!firebaseUser) {
        setRole(null);
        setLoading(false);
        return;
      }
      try {
        const ref = doc(db, "users", firebaseUser.uid);
        const snap = await getDoc(ref);
        const data = snap.data() as { role?: Role } | undefined;
        if (data?.role === "Patient" || data?.role === "Doctor" || data?.role === "Admin") {
          setRole(data.role);
        } else {
          const cached = localStorage.getItem("localRole") as Role | null;
          if (cached === "Patient" || cached === "Doctor" || cached === "Admin") {
            setRole(cached);
            await setDoc(ref, {
              role: cached,
              updatedAt: serverTimestamp()
            }, { merge: true });
          } else {
            setRole(null);
          }
        }
      } catch {
        const cached = localStorage.getItem("localRole") as Role | null;
        if (cached === "Patient" || cached === "Doctor" || cached === "Admin") {
          setRole(cached);
        } else {
          setRole(null);
        }
      } finally {
        setLoading(false);
      }
    });
    return () => unsub();
  }, []);

  const logout = async () => {
    await signOut(auth);
  };

  const showToast = (message: string, kind: ToastState["kind"] = "info") => {
    setToast({ message, kind });
    window.setTimeout(() => {
      setToast((current) => (current?.message === message ? null : current));
    }, 3500);
  };

  const clearToast = () => setToast(null);

  return (
    <AuthContext.Provider value={{ user, role, loading, logout }}>
      <ToastContext.Provider value={{ toast, showToast, clearToast }}>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<RoleLanding />} />
            <Route path="/login" element={<UnifiedLogin />} />
            <Route path="/seed" element={<SeedDemo />} />

            <Route
              path="/patient"
              element={
                <RequireRole role="Patient">
                  <RoleShell title="Patient" tabs={patientTabs} />
                </RequireRole>
              }
            >
              <Route index element={<Navigate to="assistant" replace />} />
              <Route path="assistant" element={<PatientAssistant />} />
              <Route path="records" element={<PatientRecords />} />
              <Route path="consent" element={<PatientConsent />} />
              <Route path="lab" element={<PatientLabAuditor />} />
            </Route>

            <Route
              path="/doctor"
              element={
                <RequireRole role="Doctor">
                  <RoleShell title="Doctor" tabs={doctorTabs} accent="orange" />
                </RequireRole>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<DoctorDashboard />} />
              <Route path="record" element={<DoctorPatientRecord />} />
              <Route path="consultation" element={<DoctorConsultation />} />
              <Route path="prescription" element={<DoctorPrescription />} />
            </Route>

            <Route
              path="/admin"
              element={
                <RequireRole role="Admin">
                  <RoleShell title="Admin" tabs={adminTabs} accent="orange" />
                </RequireRole>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<AdminDashboard />} />
              <Route path="patients" element={<AdminPatientManagement />} />
              <Route path="doctors" element={<AdminDoctorManagement />} />
              <Route path="ai-monitor" element={<AdminAIDiagnosis />} />
              <Route path="emergency" element={<AdminEmergencyMonitoring />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        {toast ? (
          <div className="fixed bottom-6 right-6 z-50 max-w-xs rounded-2xl bg-slate-900 px-4 py-3 text-xs text-white shadow-lg">
            {toast.message}
          </div>
        ) : null}
      </ToastContext.Provider>
    </AuthContext.Provider>
  );
}

function RoleLanding() {
  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-8 px-4 py-16">
        <div className="text-center">
          <p className="text-xs uppercase tracking-[0.3em] text-slate-400">
            Synapse
          </p>
          <h1 className="mt-3 font-display text-4xl font-bold text-slate-900">
            Choose Your Role
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Secure access to the right workspace for patients, doctors, and admins.
          </p>
        </div>
        <div className="grid w-full gap-6 md:grid-cols-3">
          {[
            { title: "Patient", text: "Symptom triage, records, consent" },
            { title: "Doctor", text: "Queues, diagnosis, consultations" },
            { title: "Admin", text: "Operations, analytics, oversight" }
          ].map((card) => (
            <a
              key={card.title}
              href="/login"
              className="card rounded-3xl p-6 text-left transition hover:-translate-y-1"
            >
              <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                {card.title}
              </p>
              <p className="mt-3 text-lg font-semibold text-slate-900">
                {card.text}
              </p>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

function useAuth() {
  return useContext(AuthContext);
}

function useToast() {
  return useContext(ToastContext);
}

function RequireRole({
  role,
  children
}: {
  role: Role;
  children: ReactNode;
}) {
  const { user, role: currentRole, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <div className="mx-auto flex max-w-3xl items-center justify-center px-4 py-24">
          <div className="card rounded-3xl px-8 py-6 text-sm text-slate-600">
            Loading secure workspace...
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    if (MOCK_MODE && currentRole === role) {
      return <>{children}</>;
    }
    return <Navigate to="/login" replace />;
  }

  if (currentRole !== role) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function UnifiedLogin() {
  const [role, setRole] = useState<Role>("Patient");
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const goToRole = (resolvedRole: Role) => {
    if (resolvedRole === "Patient") navigate("/patient/assistant");
    if (resolvedRole === "Doctor") navigate("/doctor/dashboard");
    if (resolvedRole === "Admin") navigate("/admin/dashboard");
  };

  const proceed = async () => {
    setError(null);
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        const result = await createUserWithEmailAndPassword(
          auth,
          email,
          password
        );
        await setDoc(doc(db, "users", result.user.uid), {
          role,
          email,
          createdAt: serverTimestamp()
        });
        localStorage.setItem("localRole", role);
        goToRole(role);
        return;
      }

      const result = await signInWithEmailAndPassword(auth, email, password);
      const ref = doc(db, "users", result.user.uid);
      const snap = await getDoc(ref);
      const data = snap.data() as { role?: Role } | undefined;
      if (!data?.role) {
        await setDoc(ref, { role, email, createdAt: serverTimestamp() });
        localStorage.setItem("localRole", role);
        goToRole(role);
      } else {
        localStorage.setItem("localRole", data.role);
        goToRole(data.role);
      }
    } catch (err: any) {
      const code = err?.code as string | undefined;
      if (code === "auth/weak-password") {
        setError("Password must be at least 6 characters.");
      } else if (code === "auth/email-already-in-use") {
        setError("Email already in use. Try signing in.");
      } else if (code === "auth/invalid-email") {
        setError("Invalid email address.");
      } else if (code === "auth/invalid-credential") {
        setError("Incorrect email or password.");
      } else if (code === "auth/operation-not-allowed") {
        setError("Email/Password sign-in is not enabled in Firebase.");
      } else {
        setError("Unable to sign in. Check credentials and try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
              +
            </div>
            <div>
              <p className="font-display text-lg font-semibold">
                Synapse
              </p>
              <p className="text-xs text-slate-500">
                Privacy-First Healthcare Access
              </p>
            </div>
          </div>
          <button className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-500">
            Help
          </button>
        </div>

        <div className="card soft-shadow rounded-3xl p-8">
          <div className="mx-auto mb-4 flex w-fit items-center gap-2 rounded-full bg-emerald-100 px-4 py-2 text-xs font-semibold text-emerald-700">
            AES-256 Bit Encryption Active
          </div>
          <h1 className="text-center font-display text-3xl font-bold">
            Welcome Back
          </h1>
          <p className="text-center text-sm text-slate-500">
            Select your role to continue to your dashboard
          </p>

          <div className="mx-auto mt-6 flex max-w-lg rounded-2xl border border-slate-200 bg-slate-50 p-1">
            {(["Patient", "Doctor", "Admin"] as Role[]).map((item) => (
              <button
                key={item}
                onClick={() => setRole(item)}
                className={`flex-1 rounded-xl py-2 text-sm font-semibold ${
                  role === item
                    ? "bg-blue-600 text-white"
                    : "text-slate-500 hover:bg-white"
                }`}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="mx-auto mt-6 max-w-lg rounded-2xl border border-slate-200 bg-white p-6">
            <label className="text-xs font-semibold text-slate-500">
              Email or Mobile Number
            </label>
            <input
              className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm"
              placeholder="name@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />

            <div className="mt-4 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-500">
                Password
              </label>
              <button className="text-xs font-semibold text-blue-600">
                Forgot?
              </button>
            </div>
            <input
              type="password"
              className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm"
              placeholder="********"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />

            <button
              onClick={proceed}
              className="mt-5 w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white shadow-md"
            >
              {busy ? "Please wait..." : mode === "signup" ? "Create Account" : "Sign In"}
            </button>
            {error ? (
              <p className="mt-3 text-xs text-rose-500">{error}</p>
            ) : null}
            <div className="mt-6 flex items-center gap-3 text-xs text-slate-400">
              <div className="h-px flex-1 bg-slate-200" />
              OR CONTINUE WITH
              <div className="h-px flex-1 bg-slate-200" />
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button
                onClick={() => showToast("OTP login is simulated for the demo.")}
                className="rounded-xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-700"
              >
                OTP Login
              </button>
              <button
                onClick={() => showToast("Biometric login is simulated for the demo.")}
                className="rounded-xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-700"
              >
                Biometric
              </button>
            </div>
            <button
              onClick={() =>
                setMode((prev) => (prev === "login" ? "signup" : "login"))
              }
              className="mt-4 w-full text-xs font-semibold text-blue-600"
            >
              {mode === "login"
                ? "Create a new account"
                : "Already have an account? Sign in"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SeedDemo() {
  const [status, setStatus] = useState<string | null>(null);
  const demoUsers: { role: Role; email: string; password: string }[] = [
    { role: "Doctor", email: "cardio.demo@ruralhealth.ai", password: "DemoPass1" },
    { role: "Doctor", email: "gyn.demo@ruralhealth.ai", password: "DemoPass1" },
    { role: "Doctor", email: "general.demo@ruralhealth.ai", password: "DemoPass1" },
    { role: "Admin", email: "admin.demo@ruralhealth.ai", password: "DemoPass1" },
    { role: "Patient", email: "patient.demo@ruralhealth.ai", password: "DemoPass1" }
  ];

  const upsertUser = async (email: string, password: string, role: Role) => {
    const specializationMap: Record<string, string> = {
      "cardio.demo@ruralhealth.ai": "Cardiology",
      "gyn.demo@ruralhealth.ai": "Gynecology",
      "general.demo@ruralhealth.ai": "General"
    };
    const specialization = specializationMap[email];
    try {
      const logged = await signInWithEmailAndPassword(auth, email, password);
      const updatePayload: Record<string, unknown> = {
        role,
        email,
        updatedAt: serverTimestamp()
      };
      if (specialization) updatePayload.specialization = specialization;
      await setDoc(doc(db, "users", logged.user.uid), updatePayload, {
        merge: true
      });
      return;
    } catch (err: any) {
      if (err?.code !== "auth/user-not-found") {
        throw err;
      }
    }

    const created = await createUserWithEmailAndPassword(auth, email, password);
    const createPayload: Record<string, unknown> = {
      role,
      email,
      createdAt: serverTimestamp()
    };
    if (specialization) createPayload.specialization = specialization;
    await setDoc(doc(db, "users", created.user.uid), createPayload);
  };

  const seed = async () => {
    setStatus("Seeding demo accounts...");
    try {
      for (const user of demoUsers) {
        await upsertUser(user.email, user.password, user.role);
      }
      await signOut(auth);
      setStatus("Demo accounts ready. You can sign in with the credentials below.");
    } catch (err: any) {
      const code = err?.code as string | undefined;
      if (code === "auth/email-already-in-use" || code === "auth/wrong-password") {
        setStatus(
          "Demo account exists with a different password. Delete it in Firebase Auth or reset the password, then retry."
        );
      } else if (code === "auth/invalid-email") {
        setStatus("Invalid demo email format. Please update the seed list.");
      } else if (code === "auth/weak-password") {
        setStatus("Demo password is too weak. Update it and retry.");
      } else {
        setStatus("Failed to seed demo accounts. Check console for details.");
      }
      // eslint-disable-next-line no-console
      console.error(err);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="card rounded-3xl p-8">
          <h1 className="font-display text-2xl font-bold">Seed Demo Accounts</h1>
          <p className="mt-2 text-sm text-slate-500">
            This will create or update demo Doctor/Admin/Patient accounts in Firebase Auth
            and store their roles in Firestore.
          </p>
          <button
            onClick={seed}
            className="mt-6 rounded-2xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white"
          >
            Create Demo Accounts
          </button>
          {status ? <p className="mt-4 text-xs text-slate-600">{status}</p> : null}

          <div className="mt-6 rounded-2xl bg-slate-50 p-4 text-sm">
            <p className="text-xs font-semibold text-slate-500">Demo credentials</p>
            <ul className="mt-2 space-y-1 text-sm text-slate-700">
              <li>Cardiologist: cardio.demo@ruralhealth.ai / DemoPass1</li>
              <li>Gynecologist: gyn.demo@ruralhealth.ai / DemoPass1</li>
              <li>General: general.demo@ruralhealth.ai / DemoPass1</li>
              <li>Admin: admin.demo@ruralhealth.ai / DemoPass1</li>
              <li>Patient: patient.demo@ruralhealth.ai / DemoPass1</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

function RoleShell({
  title,
  tabs,
  accent
}: {
  title: string;
  tabs: Tab[];
  accent?: "orange";
}) {
  const { logout } = useAuth();
  const { showToast } = useToast();

  const handleSimulatedClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const button = target.closest("button");
    if (!button) return;
    if (button.dataset.real === "true") return;
    if (button.disabled) return;
    const label = button.textContent?.trim() || "Action";
    showToast(`Simulated action: ${label}`, "info");
  };
  return (
    <div className="min-h-screen" onClick={handleSimulatedClick}>
      <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-8">
        <header className="mb-6 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white/70 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-2xl text-white ${
                accent === "orange" ? "bg-orange-500" : "bg-blue-600"
              }`}
            >
              +
            </div>
            <div>
              <p className="font-display text-lg font-semibold text-slate-900">
                {title} Portal
              </p>
              <p className="text-xs text-slate-500">
                Secure role-based workspace
              </p>
            </div>
          </div>
          <nav className="flex flex-wrap items-center gap-2">
            {tabs.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `rounded-full px-4 py-2 text-xs font-semibold transition ${
                    isActive
                      ? accent === "orange"
                        ? "bg-orange-500 text-white"
                        : "bg-blue-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`
                }
              >
                {tab.label}
              </NavLink>
            ))}
            <button
              onClick={logout}
              className="rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              data-real="true"
            >
              Sign Out
            </button>
          </nav>
        </header>
        <Outlet />
      </div>
    </div>
  );
}

function PatientAssistant() {
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([
    "Fever",
    "Headache"
  ]);
  const [triage, setTriage] = useState<{
    risk_level: string;
    explanation: string;
    recommendation: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [symptomText, setSymptomText] = useState("");
  const [aiResult, setAiResult] = useState<{
    possible_condition: string;
    explanation: string;
    risk_level?: string;
  } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [sendStatus, setSendStatus] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const [emergencyStatus, setEmergencyStatus] = useState<string | null>(null);
  const [emergencyBusy, setEmergencyBusy] = useState(false);
  const mockHospitals = [
    { name: "City General Hospital", distance: "1.2 km" },
    { name: "Apollo Emergency Center", distance: "2.4 km" },
    { name: "CarePlus Hospital", distance: "3.1 km" }
  ];

  useEffect(() => {
    setSpeechSupported(
      Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
    );
  }, []);

  const toggleSymptom = (symptom: string) => {
    setSelectedSymptoms((prev) =>
      prev.includes(symptom)
        ? prev.filter((item) => item !== symptom)
        : [...prev, symptom]
    );
  };

  const runTriage = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/triage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symptoms: selectedSymptoms, text: symptomText })
      });
      if (!response.ok) throw new Error("Triage request failed");
      const data = await response.json();
      setTriage(data);
    } catch (error) {
      setTriage({
        risk_level: "Unavailable",
        explanation: "Unable to reach the triage service.",
        recommendation: "Please try again or contact support."
      });
    } finally {
      setLoading(false);
    }
  };

  const toggleListening = () => {
    const SpeechRecognitionImpl =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognitionImpl) {
      setAiError("Voice input is not supported in this browser.");
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    setAiError(null);
    const recognition = new SpeechRecognitionImpl();
    recognition.lang = "en-IN";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      setSymptomText((prev) =>
        prev ? `${prev.trim()} ${transcript}` : transcript
      );
    };
    recognition.onerror = (event) => {
      setAiError(`Voice input error: ${event.error}`);
      setIsListening(false);
    };
    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  const generatePossibleCondition = async () => {
    setAiLoading(true);
    setAiError(null);
    setAiResult(null);
    setSendStatus(null);
    try {
      const response = await fetch(`${API_BASE}/assistant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: symptomText,
          symptoms: selectedSymptoms
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          data?.explanation || "AI request failed. Please try again."
        );
      }
      setAiResult(data);
      await routeToSpecialistAndSend(data);
    } catch (error) {
      const simulated = buildSimulatedSummary();
      setAiResult(simulated);
      setAiError(null);
      await routeToSpecialistAndSend(simulated, true);
    } finally {
      setAiLoading(false);
    }
  };

  const pickSpecialty = (symptoms: string[], text: string) => {
    const blob = `${symptoms.join(" ")} ${text}`.toLowerCase();
    if (blob.includes("chest") || blob.includes("heart") || blob.includes("breath")) {
      return "Cardiology";
    }
    if (blob.includes("preg") || blob.includes("period") || blob.includes("uterus")) {
      return "Gynecology";
    }
    if (blob.includes("seizure") || blob.includes("migraine") || blob.includes("headache")) {
      return "Neurology";
    }
    if (blob.includes("child") || blob.includes("infant") || blob.includes("pediatric")) {
      return "Pediatrics";
    }
    return "General";
  };

  const routeToSpecialistAndSend = async (
    summary: {
    possible_condition: string;
    explanation: string;
    risk_level?: string;
  },
    simulateOnFail = false
  ) => {
    try {
      const specialty = pickSpecialty(selectedSymptoms, symptomText);
      const demoSpecialistMap: Record<string, string> = {
        Cardiology: "cardio.demo@ruralhealth.ai",
        Gynecology: "gyn.demo@ruralhealth.ai",
        General: "general.demo@ruralhealth.ai"
      };
      const doctorsRef = collection(db, "users");
      const demoEmail = demoSpecialistMap[specialty];
      let doctorId: string | null = null;

      if (demoEmail) {
        const demoQuery = query(
          doctorsRef,
          where("email", "==", demoEmail),
          limit(1)
        );
        const demoSnap = await getDocs(demoQuery);
        doctorId = demoSnap.docs[0]?.id || null;
      }

      if (!doctorId) {
        const q = query(
          doctorsRef,
          where("role", "==", "Doctor"),
          where("specialization", "==", specialty),
          limit(1)
        );
        const snap = await getDocs(q);
        doctorId = snap.docs[0]?.id || null;
      }

      await addDoc(collection(db, "doctorInbox"), {
        doctorId,
        specialty,
        patientId: auth.currentUser?.uid || null,
        symptoms: selectedSymptoms,
        textInput: symptomText,
        summary,
        createdAt: serverTimestamp()
      });

      setSendStatus(
        doctorId
          ? `Sent to ${specialty} specialist.`
          : `No ${specialty} specialist found. Sent to unassigned inbox.`
      );
    } catch (error) {
      setSendStatus(
        simulateOnFail
          ? "Simulated send to specialist (offline mode)."
          : "Unable to send summary to specialist."
      );
    }
  };

  const buildSimulatedSummary = () => {
    const blob = `${symptomText} ${selectedSymptoms.join(" ")}`.toLowerCase();
    if (blob.includes("heart") || blob.includes("chest")) {
      return {
        possible_condition: "Possible cardiac emergency",
        explanation:
          "Chest discomfort or heart-related symptoms require urgent medical attention.",
        risk_level: "HIGH"
      };
    }
    if (blob.includes("vomit") || blob.includes("nausea") || blob.includes("stomach")) {
      return {
        possible_condition: "Gastroenteritis (viral stomach infection)",
        explanation:
          "Nausea, vomiting, and stomach discomfort are common with viral gastroenteritis.",
        risk_level: "MODERATE"
      };
    }
    return {
      possible_condition: "Viral illness (common cold or flu)",
      explanation:
        "Fever, headache, and fatigue commonly indicate a viral infection. Monitor symptoms.",
      risk_level: "LOW"
    };
  };

  const handleEmergencyCall = () => {
    if (!navigator.geolocation) {
      setEmergencyStatus("Geolocation is not supported in this browser.");
      return;
    }

    const hospitals = [
      { name: "City General Hospital", lat: 17.385, lng: 78.4867 },
      { name: "Metro Health Center", lat: 17.438, lng: 78.458 },
      { name: "Riverfront Medical", lat: 17.412, lng: 78.45 }
    ];
    const toRad = (value: number) => (value * Math.PI) / 180;
    const distanceKm = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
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

    setEmergencyBusy(true);
    setEmergencyStatus("Locating you...");

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const response = await fetch(`${API_BASE}/emergency-alert`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              latitude: position.coords.latitude,
              longitude: position.coords.longitude
            })
          });
          const data = await response.json();
          if (!response.ok) {
            throw new Error(data?.error || "Failed to send alert.");
          }
          setEmergencyStatus(
            `Alert sent to ${data.payload.hospital}. Location: ${data.payload.address}`
          );
        } catch (error) {
          const nearest = hospitals
            .map((h) => ({
              ...h,
              distanceKm: distanceKm(
                { lat: position.coords.latitude, lng: position.coords.longitude },
                h
              )
            }))
            .sort((a, b) => a.distanceKm - b.distanceKm)[0];
          setEmergencyStatus(
            `Simulated alert sent to ${nearest?.name || "nearest hospital"} at (${position.coords.latitude.toFixed(
              4
            )}, ${position.coords.longitude.toFixed(4)}).`
          );
        } finally {
          setEmergencyBusy(false);
        }
      },
      (error) => {
        setEmergencyBusy(false);
        setEmergencyStatus(
          error.code === error.PERMISSION_DENIED
            ? "Location permission denied."
            : "Unable to fetch your location."
        );
      }
    );
  };

  return (
    <div className="space-y-8">
      <div className="rounded-3xl bg-red-600 px-6 py-4 text-white shadow-lg">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold">Emergency Warning</p>
            <p className="text-xs text-red-100">
              If you experience severe breathing problems or chest pain, please call 108 immediately.
            </p>
          </div>
          <button
            onClick={handleEmergencyCall}
            className="rounded-full bg-white px-6 py-2 text-xs font-semibold text-red-600"
            data-real="true"
          >
            {emergencyBusy ? "Sending..." : "Call Now"}
          </button>
        </div>
        {emergencyStatus ? (
          <p className="mt-3 text-xs text-red-100">{emergencyStatus}</p>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-6">
          <div className="card rounded-3xl p-6">
            <p className="text-xs font-semibold text-blue-600">AI Assistant</p>
            <p className="mt-2 text-sm text-slate-700">
              Hello! I am your health assistant. How are you feeling today?
            </p>
          </div>

          <div className="flex justify-end">
            <div className="rounded-3xl bg-blue-600 px-5 py-3 text-sm text-white">
              I have fever and headache.
            </div>
          </div>

          <div className="card rounded-3xl p-6">
            <p className="text-xs font-semibold text-blue-600">AI Assistant</p>
            <p className="mt-2 text-sm text-slate-700">
              How long have you had the fever?
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {[
                { label: "Less than 1 day" },
                { label: "1-3 days", active: true },
                { label: "More than 3 days" }
              ].map((item) => (
                <button
                  key={item.label}
                  className={`rounded-2xl border px-4 py-3 text-sm font-semibold ${
                    item.active
                      ? "border-blue-500 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="card rounded-3xl p-6">
            <p className="text-xs font-semibold text-blue-600">AI Assistant</p>
            <p className="mt-2 text-sm text-slate-700">
              Do you have any of these symptoms? Select all that apply:
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {["Fever", "Cold", "Cough", "Chest pain", "Fatigue"].map(
                (symptom) => (
                  <button
                    key={symptom}
                    onClick={() => toggleSymptom(symptom)}
                    className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                      selectedSymptoms.includes(symptom)
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {symptom}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="card rounded-3xl border border-amber-200 p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-amber-500">
                  Health Result
                </p>
                <p className="mt-2 text-lg font-semibold text-slate-900">
                  Possible Condition:{" "}
                  {aiResult?.possible_condition || "Fever Infection"}
                </p>
                <p className="text-xs text-slate-500">Confidence: Moderate</p>
              </div>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">
                {triage?.risk_level || aiResult?.risk_level || "Moderate Risk"}
              </span>
            </div>
            <ul className="mt-4 text-sm text-slate-600">
              <li>
                Based on your reported symptoms:{" "}
                {selectedSymptoms.length ? selectedSymptoms.join(", ") : "None"}
              </li>
              {symptomText ? (
                <li>Free text input: {symptomText}</li>
              ) : null}
              {triage?.explanation ? <li>{triage.explanation}</li> : null}
              {!triage?.explanation && aiResult?.explanation ? (
                <li>{aiResult.explanation}</li>
              ) : null}
            </ul>
            <div className="mt-4 rounded-2xl bg-slate-50 p-4">
              <p className="text-xs font-semibold text-slate-500">Recommended Actions</p>
              <ul className="mt-2 text-sm text-slate-600">
                {triage?.recommendation ? (
                  <li>{triage.recommendation}</li>
                ) : (
                  <>
                    <li>Rest and drink plenty of fluids</li>
                    <li>Monitor temperature every 4 hours</li>
                  </>
                )}
              </ul>
            </div>
            <button
              onClick={runTriage}
              className="mt-4 w-full rounded-2xl bg-blue-600 py-3 text-sm font-semibold text-white"
              data-real="true"
            >
              {loading ? "Running Triage..." : "Run AI Triage"}
            </button>
          </div>

          <div className="card rounded-3xl p-6">
            <h3 className="text-sm font-semibold">Nearby Hospitals</h3>
            <div className="mt-4 space-y-3">
              {mockHospitals.map((hospital) => (
                <div
                  key={hospital.name}
                  className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 text-sm"
                >
                  <span className="font-semibold text-slate-700">
                    {hospital.name}
                  </span>
                  <span className="text-xs text-slate-500">
                    {hospital.distance}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card rounded-3xl p-6">
            <p className="text-sm font-semibold text-slate-700">
              Would you like to speak with a doctor now for a formal diagnosis?
            </p>
            <div className="mt-4 flex items-center gap-4 rounded-2xl bg-slate-50 p-4">
              <div className="h-12 w-12 rounded-full bg-slate-200" />
              <div>
                <p className="text-sm font-semibold">Dr. Rao</p>
                <p className="text-xs text-emerald-600">Available Now</p>
              </div>
            </div>
            <div className="mt-4 grid gap-3">
              <button className="rounded-2xl border border-blue-200 bg-blue-50 py-3 text-sm font-semibold text-blue-700">
                Chat with Doctor
              </button>
              <button className="rounded-2xl bg-blue-600 py-3 text-sm font-semibold text-white">
                Call Doctor
              </button>
            </div>
          </div>

          <div className="card rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase tracking-[0.2em] text-slate-400">
                Voice Input
              </span>
              <button
                onClick={toggleListening}
                className={`rounded-full px-4 py-2 text-xs font-semibold text-white ${
                  isListening ? "bg-rose-500" : "bg-blue-600"
                }`}
              >
                {isListening ? "Stop Recording" : "Start Recording"}
              </button>
            </div>
            {!speechSupported ? (
              <p className="mt-3 text-xs text-rose-500">
                Voice input is not supported in this browser.
              </p>
            ) : null}
            <input
              className="mt-4 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm"
              placeholder="Type your symptoms here..."
              value={symptomText}
              onChange={(event) => setSymptomText(event.target.value)}
            />
            <button
              onClick={generatePossibleCondition}
              className="mt-4 w-full rounded-2xl bg-slate-900 py-3 text-sm font-semibold text-white"
              data-real="true"
            >
              {aiLoading ? "Generating..." : "Generate Possible Condition"}
            </button>
            {aiError ? (
              <p className="mt-3 text-xs text-rose-500">{aiError}</p>
            ) : null}
            {sendStatus ? (
              <p className="mt-2 text-xs text-emerald-600">{sendStatus}</p>
            ) : null}
            {aiResult ? (
              <div className="mt-4 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm text-slate-700">
                <p className="text-xs font-semibold text-blue-700">
                  Possible Condition
                </p>
                <p className="mt-1 text-base font-semibold">
                  {aiResult.possible_condition}
                </p>
                <p className="mt-2 text-xs text-slate-600">
                  {aiResult.explanation}
                </p>
                <p className="mt-3 text-[11px] text-slate-500">
                  Disclaimer: This is AI guidance, not a medical diagnosis.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function PatientRecords() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-3xl font-bold text-slate-900">
          Medical Records
        </h2>
        <p className="text-sm text-slate-500">
          Securely view and download your health documents from any location.
        </p>
      </div>

      <div className="card rounded-2xl p-4">
        <input
          className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm"
          placeholder="Search by name or date..."
        />
      </div>

      <div className="space-y-4">
        {[
          { name: "Blood Test - Comprehensive", date: "March 12, 2024", type: "Lab Results" },
          { name: "Chest X-ray", date: "March 10, 2024", type: "Imaging" },
          { name: "Annual Prescription", date: "March 05, 2024", type: "Medication" },
          { name: "ECG Report", date: "February 20, 2024", type: "Cardiology" }
        ].map((item) => (
          <div key={item.name} className="card flex flex-col gap-4 rounded-3xl p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-900">{item.name}</p>
              <p className="text-xs text-slate-500">
                {item.date} • {item.type}
              </p>
            </div>
            <div className="flex gap-3">
              <button className="rounded-xl bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700">
                View
              </button>
              <button className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
                Download
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PatientConsent() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [requests, setRequests] = useState<
    {
      id: string;
      doctorId: string;
      doctorName: string;
      purpose: string;
      durationDays: number;
      status: "pending" | "approved" | "denied";
      createdAt?: { seconds: number };
    }[]
  >([]);

  useEffect(() => {
    if (!user) return;
    const ref = collection(db, "consentRequests");
    const q = query(
      ref,
      where("patientId", "==", user.uid),
      orderBy("createdAt", "desc")
    );
    const unsub = onSnapshot(q, (snap) => {
      const rows = snap.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as {
          doctorId: string;
          doctorName: string;
          purpose: string;
          durationDays: number;
          status: "pending" | "approved" | "denied";
          createdAt?: { seconds: number };
        })
      }));
      setRequests(rows);
    });
    return () => unsub();
  }, [user]);

  const respond = async (id: string, status: "approved" | "denied") => {
    if (id.startsWith("demo-")) {
      setRequests((prev) =>
        prev.map((req) => (req.id === id ? { ...req, status } : req))
      );
      showToast(
        status === "approved"
          ? "Consent approved (demo)."
          : "Consent denied (demo).",
        "success"
      );
      return;
    }
    const ref = doc(db, "consentRequests", id);
    await updateDoc(ref, {
      status,
      respondedAt: serverTimestamp()
    });
    await addDoc(collection(db, "auditLogs"), {
      actorId: user?.uid,
      action: `consent_${status}`,
      consentRequestId: id,
      createdAt: serverTimestamp()
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-3xl font-bold text-slate-900">
          Consent Requests
        </h2>
        <p className="text-sm text-slate-500">
          Approve or deny doctor access to your records.
        </p>
      </div>

      <div className="space-y-4">
        {(requests.length === 0
          ? [
              {
                id: "demo-consent-1",
                doctorId: "demo-doctor",
                doctorName: "Dr. Sharma",
                purpose: "Review last 12 months history",
                durationDays: 30,
                status: "pending" as const
              }
            ]
          : requests
        ).map((request) => (
          <div key={request.id} className="card rounded-3xl p-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {request.doctorName}
                </p>
                <p className="text-xs text-slate-500">
                  Purpose: {request.purpose} • Duration: {request.durationDays} days
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  request.status === "pending"
                    ? "bg-amber-100 text-amber-700"
                    : request.status === "approved"
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-rose-100 text-rose-700"
                }`}
              >
                {request.status}
              </span>
            </div>
            {request.status === "pending" ? (
              <div className="mt-4 flex gap-3">
                <button
                  onClick={() => respond(request.id, "approved")}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
                  data-real="true"
                >
                  Allow
                </button>
                <button
                  onClick={() => respond(request.id, "denied")}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white"
                  data-real="true"
                >
                  Deny
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function PatientLabAuditor() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
      <div className="space-y-6">
        <div className="card rounded-3xl p-6">
          <h2 className="text-lg font-semibold">New Scan Audit</h2>
          <p className="text-xs text-slate-500">
            Upload your lab report for AI-powered authenticity verification.
          </p>
          <div className="mt-4 rounded-3xl border-2 border-dashed border-blue-200 bg-blue-50 p-10 text-center">
            <p className="text-sm font-semibold text-slate-600">Drag and drop report</p>
            <p className="mt-2 text-xs text-slate-400">
              Support for PDF, JPG, or PNG files up to 10MB
            </p>
            <button className="mt-6 rounded-2xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white">
              Browse Files
            </button>
          </div>
        </div>

        <div className="card rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Recent Audits</h3>
            <button className="text-xs font-semibold text-blue-600">View All</button>
          </div>
          <div className="mt-4 space-y-3">
            {[
              { name: "Blood Panel_Full.pdf", meta: "2 hours ago • City Lab Diagnostics" },
              { name: "Urinalysis_Routine.png", meta: "Yesterday • Metro Health Center" },
              { name: "Prescription_Scan.pdf", meta: "March 12, 2024 • Dr. Rao" }
            ].map((item) => (
              <div key={item.name} className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-slate-700">{item.name}</p>
                  <p className="text-xs text-slate-400">{item.meta}</p>
                </div>
                <span className="text-slate-400">›</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-6">
        <div className="card rounded-3xl p-6">
          <h3 className="text-sm font-semibold text-slate-700">Audit in Progress</h3>
          <ul className="mt-4 space-y-3 text-sm text-slate-600">
            <li>Checking lab source: City Lab (Provider #9928)</li>
            <li>Verifying digital signature: Matching RSA-2048 hash...</li>
            <li>AI tampering detection: Waiting for signature match...</li>
          </ul>
        </div>
        <div className="card rounded-3xl border border-emerald-200 bg-emerald-50 p-6">
          <p className="text-sm font-semibold text-emerald-700">Report Verified</p>
          <p className="mt-2 text-xs text-emerald-700">Issued by City Lab Diagnostics • Oct 24, 2023</p>
          <div className="mt-4 flex flex-col gap-3">
            <button className="rounded-2xl bg-blue-600 py-3 text-sm font-semibold text-white">
              Download Verified Report
            </button>
            <button className="rounded-2xl border border-emerald-300 bg-white py-3 text-sm font-semibold text-emerald-700">
              Share with Doctor
            </button>
          </div>
        </div>
        <div className="rounded-2xl bg-blue-50 p-4 text-xs text-blue-700">
          Pro Tip: Ensure your photo is clear and well-lit for the best AI detection results.
        </div>
      </div>
    </div>
  );
}

function DoctorDashboard() {
  const { user } = useAuth();
  const [inbox, setInbox] = useState<
    {
      id: string;
      patientId: string | null;
      specialty: string;
      summary: {
        possible_condition: string;
        explanation: string;
        risk_level?: string;
      };
      createdAt?: { seconds: number };
    }[]
  >([]);

  useEffect(() => {
    if (!user) return;
    const ref = collection(db, "doctorInbox");
    const q = query(
      ref,
      where("doctorId", "==", user.uid),
      orderBy("createdAt", "desc")
    );
    const unsub = onSnapshot(q, (snap) => {
      const rows = snap.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as {
          patientId: string | null;
          specialty: string;
          summary: {
            possible_condition: string;
            explanation: string;
            risk_level?: string;
          };
          createdAt?: { seconds: number };
        })
      }));
      setInbox(rows);
    });
    return () => unsub();
  }, [user]);

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-orange-50 p-6">
        <p className="text-sm text-orange-600">Welcome back, Dr. Sharma</p>
        <p className="text-2xl font-semibold text-slate-900">City General Hospital • 12 Patients Today</p>
      </div>

      <div className="card rounded-3xl p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">AI Summary Inbox</h3>
          <span className="text-xs text-slate-500">Specialist cases</span>
        </div>
        <div className="mt-4 space-y-3 text-sm">
          {inbox.length === 0 ? (
            <p className="text-xs text-slate-500">No AI summaries yet.</p>
          ) : (
            inbox.map((item) => (
              <div key={item.id} className="rounded-2xl bg-slate-50 px-4 py-3">
                <p className="text-sm font-semibold text-slate-900">
                  {item.summary.possible_condition}
                </p>
                <p className="text-xs text-slate-500">
                  {item.summary.explanation}
                </p>
                <p className="mt-1 text-xs text-orange-600">
                  Specialty: {item.specialty} • Patient: {item.patientId || "Unknown"}
                </p>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {[
          { label: "Patients Scheduled", value: "12", tone: "bg-blue-50" },
          { label: "Reports to Review", value: "5", tone: "bg-amber-50" },
          { label: "High Risk Patients", value: "2", tone: "bg-rose-50" }
        ].map((stat) => (
          <div key={stat.label} className={`card rounded-2xl p-5 ${stat.tone}`}>
            <p className="text-xs text-slate-500">{stat.label}</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="card rounded-3xl p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Patient Queue</h3>
          <button className="text-xs font-semibold text-orange-600">View All</button>
        </div>
        <div className="mt-4 space-y-3">
          {[
            { name: "Rahul", symptoms: "High Fever, Fatigue", risk: "Urgent" },
            { name: "Meena", symptoms: "Persistent Cough", risk: "Routine" },
            { name: "Amit", symptoms: "Routine Checkup", risk: "Routine" }
          ].map((row) => (
            <div key={row.name} className="flex flex-col gap-3 rounded-2xl border border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold">{row.name}</p>
                <p className="text-xs text-slate-500">{row.symptoms}</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                row.risk === "Urgent" ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"
              }`}>{row.risk}</span>
              <button className="rounded-xl bg-orange-100 px-4 py-2 text-xs font-semibold text-orange-700">
                Open Patient Record
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function DoctorPatientRecord() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [patientId, setPatientId] = useState("");
  const [purpose, setPurpose] = useState("Review medical history");
  const [durationDays, setDurationDays] = useState(30);
  const [requestStatus, setRequestStatus] = useState<string | null>(null);
  const [doctorRequests, setDoctorRequests] = useState<
    {
      id: string;
      patientId: string;
      status: "pending" | "approved" | "denied";
      purpose: string;
      durationDays: number;
    }[]
  >([]);

  useEffect(() => {
    if (!user) return;
    const ref = collection(db, "consentRequests");
    const q = query(
      ref,
      where("doctorId", "==", user.uid),
      orderBy("createdAt", "desc")
    );
    const unsub = onSnapshot(q, (snap) => {
      const rows = snap.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as {
          patientId: string;
          status: "pending" | "approved" | "denied";
          purpose: string;
          durationDays: number;
        })
      }));
      setDoctorRequests(rows);
    });
    return () => unsub();
  }, [user]);

  const requestConsent = async () => {
    if (!user) return;
    if (!patientId) {
      setRequestStatus("Enter a patient ID.");
      return;
    }
    const requestRef = await addDoc(collection(db, "consentRequests"), {
      doctorId: user.uid,
      doctorName: "Dr. Rao",
      patientId,
      purpose,
      durationDays,
      status: "pending",
      createdAt: serverTimestamp()
    });
    await addDoc(collection(db, "auditLogs"), {
      actorId: user.uid,
      action: "consent_requested",
      consentRequestId: requestRef.id,
      patientId,
      createdAt: serverTimestamp()
    });
    setRequestStatus("Consent request sent.");
    setPatientId("");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.5fr_0.9fr]">
      <div className="space-y-6">
        <div className="card rounded-3xl p-6">
          <h3 className="text-sm font-semibold">Request Patient Consent</h3>
          <p className="text-xs text-slate-500">
            Ask for access before viewing protected records.
          </p>
          <div className="mt-4 grid gap-3">
            <input
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm"
              placeholder="Patient UID"
              value={patientId}
              onChange={(event) => setPatientId(event.target.value)}
            />
            <input
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm"
              placeholder="Purpose"
              value={purpose}
              onChange={(event) => setPurpose(event.target.value)}
            />
            <input
              type="number"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm"
              placeholder="Duration (days)"
              value={durationDays}
              onChange={(event) =>
                setDurationDays(Number(event.target.value || 0))
              }
            />
            <button
              onClick={requestConsent}
              className="rounded-2xl bg-orange-500 py-3 text-sm font-semibold text-white"
              data-real="true"
            >
              Send Consent Request
            </button>
            {requestStatus ? (
              <p className="text-xs text-slate-500">{requestStatus}</p>
            ) : null}
          </div>
        </div>
        <div className="card rounded-3xl p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs text-slate-500">Patient Record</p>
              <p className="text-xl font-semibold">Rahul Sharma</p>
              <p className="text-xs text-slate-500">ID: #12345 • 28 Years, Male</p>
            </div>
            <div className="flex gap-3">
              <button className="rounded-2xl border border-orange-200 bg-orange-50 px-4 py-2 text-xs font-semibold text-orange-700">
                Upload Prescription
              </button>
              <button className="rounded-2xl bg-orange-500 px-4 py-2 text-xs font-semibold text-white">
                Add Diagnosis
              </button>
            </div>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {[
            { label: "Blood Pressure", value: "120/80", hint: "Normal Range" },
            { label: "Body Temp", value: "98.6", hint: "Stable" },
            { label: "Heart Rate", value: "72", hint: "Resting" }
          ].map((vital) => (
            <div key={vital.label} className="card rounded-2xl p-4">
              <p className="text-xs text-slate-500">{vital.label}</p>
              <p className="mt-2 text-xl font-semibold text-slate-900">{vital.value}</p>
              <p className="text-xs text-emerald-600">{vital.hint}</p>
            </div>
          ))}
        </div>

        <div className="card rounded-3xl p-6">
          <h3 className="text-sm font-semibold">Medical History Summary</h3>
          <div className="mt-4 space-y-3 text-sm text-slate-600">
            <p>Chronic Conditions: No known chronic conditions.</p>
            <p>Recent Surgeries: Appendectomy (2018) - No complications.</p>
            <p>Current Medications: Cetirizine (10mg) as needed, Multivitamin daily.</p>
          </div>
        </div>

        <div className="card rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Recent Reports</h3>
            <button className="text-xs font-semibold text-orange-600">View All</button>
          </div>
          <div className="mt-4 space-y-3">
            <div className="rounded-2xl bg-slate-50 px-4 py-3 text-sm">Comprehensive Blood Panel</div>
            <div className="rounded-2xl bg-slate-50 px-4 py-3 text-sm">Chest X-ray (Posterior-Anterior)</div>
          </div>
        </div>
        <div className="card rounded-3xl p-6">
          <h3 className="text-sm font-semibold">Consent Requests</h3>
          <div className="mt-4 space-y-3 text-sm">
            {doctorRequests.length === 0 ? (
              <p className="text-xs text-slate-500">
                No consent requests submitted yet.
              </p>
            ) : (
              doctorRequests.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-700">
                      Patient: {row.patientId}
                    </p>
                    <p className="text-xs text-slate-500">
                      {row.purpose} • {row.durationDays} days
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      row.status === "approved"
                        ? "bg-emerald-100 text-emerald-700"
                        : row.status === "denied"
                        ? "bg-rose-100 text-rose-700"
                        : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    {row.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="space-y-6">
        <div className="card rounded-3xl border border-orange-200 bg-orange-50 p-6">
          <p className="text-sm font-semibold text-orange-700">AI Predictive Analysis</p>
          <p className="mt-2 text-xs text-orange-700">Risk Assessment: Low Risk</p>
          <p className="mt-4 text-lg font-semibold text-slate-900">Mild Allergic Rhinitis</p>
          <p className="text-xs text-slate-500">94% Confidence</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {"Seasonal Pattern, Eosinophil Count, Family History".split(", ").map((tag) => (
              <span key={tag} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-orange-700">
                {tag}
              </span>
            ))}
          </div>
          <p className="mt-4 text-xs text-slate-600">
            Recommendation: Continue antihistamine therapy as prescribed.
          </p>
        </div>

        <div className="card rounded-3xl p-6">
          <p className="text-sm font-semibold">Quick Notes</p>
          <textarea
            className="mt-3 h-32 w-full rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm"
            placeholder="Type clinical notes here..."
          />
          <button className="mt-4 w-full rounded-2xl border border-orange-200 bg-orange-50 py-3 text-sm font-semibold text-orange-700">
            Save Notes
          </button>
        </div>
      </div>
    </div>
  );
}

function DoctorConsultation() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_0.9fr]">
      <div className="card flex flex-col items-center justify-center rounded-3xl p-6 text-center">
        <div className="h-40 w-40 rounded-full bg-orange-100" />
        <p className="mt-4 text-xl font-semibold">Rahul Sharma</p>
        <p className="text-xs text-orange-600">Voice Call in Progress</p>
        <div className="mt-6 w-full max-w-xs">
          <div className="h-20 rounded-2xl bg-orange-50" />
        </div>
        <div className="mt-6 flex gap-3">
          {"Mute,Audio Settings,Add Note".split(",").map((item) => (
            <button key={item} className="rounded-2xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">
              {item}
            </button>
          ))}
          <button className="rounded-full bg-rose-600 px-5 py-2 text-xs font-semibold text-white">
            End Call
          </button>
        </div>
      </div>

      <div className="space-y-4">
        <div className="card rounded-3xl p-5">
          <p className="text-sm font-semibold">Patient Information</p>
          <div className="mt-3 space-y-2 text-xs text-slate-500">
            <p>Full Name: Rahul Sharma</p>
            <p>Age / Gender: 28 / Male</p>
            <p>Blood Group: O+ Positive</p>
          </div>
        </div>
        <div className="card rounded-3xl p-5">
          <p className="text-sm font-semibold">Real-time Vitals</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-orange-50 p-3 text-center">
              <p className="text-xs text-slate-500">TEMP</p>
              <p className="text-lg font-semibold text-orange-600">101 F</p>
            </div>
            <div className="rounded-2xl bg-orange-50 p-3 text-center">
              <p className="text-xs text-slate-500">BP</p>
              <p className="text-lg font-semibold text-slate-900">120/80</p>
            </div>
          </div>
        </div>
        <div className="card rounded-3xl p-5">
          <p className="text-sm font-semibold">Symptoms</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {"High Fever, Body Ache, Dry Cough".split(", ").map((symptom) => (
              <span key={symptom} className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">
                {symptom}
              </span>
            ))}
          </div>
          <div className="mt-4 rounded-2xl bg-orange-500 p-4 text-white">
            <p className="text-xs">AI Diagnosis Result</p>
            <p className="text-lg font-semibold">Viral Fever</p>
            <p className="text-xs">78% Confidence Score</p>
          </div>
        </div>
        <div className="card rounded-3xl p-5">
          <p className="text-sm font-semibold">Medical History</p>
          <div className="mt-3 text-xs text-slate-500">
            <p>Seasonal Allergies (Diagnosed 2021)</p>
            <p>No Chronic Illness</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function DoctorPrescription() {
  return (
    <div className="space-y-6">
      <div className="card rounded-3xl p-6">
        <p className="text-xs text-slate-500">Active Patient</p>
        <p className="text-xl font-semibold">Rahul Sharma</p>
        <p className="text-xs text-slate-500">ID: #88219 • Male, 28</p>
      </div>

      <div className="card rounded-3xl p-6">
        <h3 className="text-sm font-semibold">New Prescription Details</h3>
        <div className="mt-4 space-y-4">
          {[
            { label: "Medicine Name", placeholder: "Paracetamol" },
            { label: "Dosage", placeholder: "500mg - Twice a day" },
            { label: "Duration", placeholder: "5 Days" }
          ].map((field) => (
            <div key={field.label}>
              <label className="text-xs font-semibold text-slate-500">{field.label}</label>
              <input
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm"
                placeholder={field.placeholder}
              />
            </div>
          ))}
          <div>
            <label className="text-xs font-semibold text-slate-500">Special Instructions</label>
            <textarea
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm"
              placeholder="Take after meals with warm water."
            />
          </div>
        </div>
        <button className="mt-6 w-full rounded-2xl bg-orange-500 py-3 text-sm font-semibold text-white">
          Send to Patient
        </button>
      </div>

      <div className="rounded-2xl bg-orange-50 p-4 text-xs text-orange-700">
        View Rahul's previous history • Open Records
      </div>
    </div>
  );
}

function AdminDashboard() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-4">
        {[
          { label: "Total Patients", value: "1,240" },
          { label: "Active Doctors", value: "42" },
          { label: "Consultations Today", value: "85" },
          { label: "Available Beds", value: "28" }
        ].map((stat) => (
          <div key={stat.label} className="card rounded-2xl p-5">
            <p className="text-xs text-slate-500">{stat.label}</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-4">
          <div className="card rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Resource Overview</h3>
              <button className="text-xs font-semibold text-orange-600">View All</button>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl bg-blue-50 p-4">
                <p className="text-xs text-slate-500">ICU Beds</p>
                <p className="text-2xl font-semibold text-blue-700">8 Available</p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-4">
                <p className="text-xs text-slate-500">General Beds</p>
                <p className="text-2xl font-semibold text-slate-700">20 Available</p>
              </div>
            </div>
          </div>

          <div className="card rounded-3xl p-6">
            <h3 className="text-sm font-semibold">Doctor Workload Status</h3>
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold">Dr. Rao</p>
                  <p className="text-xs text-slate-500">Senior Cardiologist</p>
                </div>
                <span className="text-xs font-semibold text-orange-600">10 Patients</span>
              </div>
              <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold">Dr. Mehta</p>
                  <p className="text-xs text-slate-500">Pediatrician</p>
                </div>
                <span className="text-xs font-semibold text-orange-600">4 Patients</span>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Upcoming Appointments</h3>
              <span className="text-xs text-slate-500">Oct 24, 2023</span>
            </div>
            <div className="mt-4 space-y-3">
              {[
                { time: "10:00 AM", name: "Rahul", doctor: "Dr. Rao" },
                { time: "11:00 AM", name: "Meena", doctor: "Dr. Mehta" },
                { time: "01:30 PM", name: "Suresh Kumar", doctor: "Dr. Rao" }
              ].map((appt) => (
                <div key={appt.time} className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold">{appt.name}</p>
                    <p className="text-xs text-slate-500">{appt.time} • {appt.doctor}</p>
                  </div>
                  <div className="flex gap-2">
                    <button className="rounded-full bg-emerald-500 px-3 py-1 text-xs font-semibold text-white">
                      Approve
                    </button>
                    <button className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600">
                      Reschedule
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl bg-orange-500 p-6 text-white">
            <p className="text-lg font-semibold">AI-Powered Bed Prediction</p>
            <p className="mt-2 text-sm text-orange-100">
              Optimize allocation using predictive analysis for the next 24 hours.
            </p>
            <div className="mt-4 flex gap-3">
              <button className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-orange-600">
                Pre-allocate Now
              </button>
              <button className="rounded-full border border-white/40 px-4 py-2 text-xs font-semibold text-white">
                Dismiss
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AdminPatientManagement() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-3xl font-bold">Patient Management</h2>
          <p className="text-sm text-slate-500">
            Manage and monitor health records across all regional centers.
          </p>
        </div>
        <button className="rounded-2xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white">
          Add New Patient
        </button>
      </div>

      <div className="card rounded-3xl p-4">
        <div className="flex flex-wrap gap-3">
          <input
            className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm"
            placeholder="Search by Name, Phone, or Patient ID"
          />
          <select className="rounded-2xl border border-slate-200 bg-white px-3 py-3 text-sm">
            <option>All Regions</option>
          </select>
          <select className="rounded-2xl border border-slate-200 bg-white px-3 py-3 text-sm">
            <option>Risk: All</option>
          </select>
          <button className="rounded-2xl bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700">
            Apply Filters
          </button>
        </div>
      </div>

      <div className="card rounded-3xl p-4">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="py-2">Patient ID</th>
              <th>Name</th>
              <th>Age</th>
              <th>Location</th>
              <th>Last Consultation</th>
              <th>Risk Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {[
              { id: "#PT-8821", name: "John Doe", age: "45", loc: "North", date: "Oct 12, 2023", risk: "High" },
              { id: "#PT-7712", name: "Jane Smith", age: "32", loc: "South", date: "Oct 10, 2023", risk: "Low" },
              { id: "#PT-6543", name: "Robert Brown", age: "68", loc: "East", date: "Oct 08, 2023", risk: "Medium" }
            ].map((row) => (
              <tr key={row.id} className="border-t border-slate-100">
                <td className="py-3 font-semibold text-blue-600">{row.id}</td>
                <td>{row.name}</td>
                <td>{row.age}</td>
                <td>{row.loc}</td>
                <td>{row.date}</td>
                <td>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    row.risk === "High"
                      ? "bg-rose-100 text-rose-700"
                      : row.risk === "Medium"
                      ? "bg-amber-100 text-amber-700"
                      : "bg-emerald-100 text-emerald-700"
                  }`}>
                    {row.risk} Risk
                  </span>
                </td>
                <td className="text-slate-400">•••</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminDoctorManagement() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-3xl font-bold">Doctor Management</h2>
        <button className="rounded-2xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white">
          Add New Doctor
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {[
          { label: "Total Doctors", value: "1,284" },
          { label: "Online Doctors", value: "422" },
          { label: "Consultations Today", value: "85" }
        ].map((stat) => (
          <div key={stat.label} className="card rounded-2xl p-5">
            <p className="text-xs text-slate-500">{stat.label}</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="card rounded-3xl p-4">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="py-2">Doctor ID</th>
              <th>Name</th>
              <th>Specialization</th>
              <th>Hospital</th>
              <th>Status</th>
              <th>Consultations</th>
            </tr>
          </thead>
          <tbody>
            {[
              { id: "DOC-001", name: "Dr. Sarah Jenkins", spec: "Cardiology", hosp: "City General", status: "Available", count: 124 },
              { id: "DOC-002", name: "Dr. Michael Chen", spec: "Neurology", hosp: "St. Mary's", status: "In Consultation", count: 89 },
              { id: "DOC-003", name: "Dr. Alisha Reed", spec: "Pediatrics", hosp: "Children's Health", status: "Offline", count: 156 }
            ].map((row) => (
              <tr key={row.id} className="border-t border-slate-100">
                <td className="py-3 font-semibold text-slate-700">{row.id}</td>
                <td>{row.name}</td>
                <td>
                  <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">
                    {row.spec}
                  </span>
                </td>
                <td>{row.hosp}</td>
                <td>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    row.status === "Available"
                      ? "bg-emerald-100 text-emerald-700"
                      : row.status === "In Consultation"
                      ? "bg-amber-100 text-amber-700"
                      : "bg-slate-100 text-slate-500"
                  }`}>
                    {row.status}
                  </span>
                </td>
                <td>{row.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminAIDiagnosis() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_0.8fr]">
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { label: "AI Diagnoses Today", value: "1,284" },
            { label: "Emergency Alerts", value: "12" },
            { label: "Avg Response Time", value: "4.2 mins" }
          ].map((stat) => (
            <div key={stat.label} className="card rounded-2xl p-5">
              <p className="text-xs text-slate-500">{stat.label}</p>
              <p className="mt-2 text-2xl font-semibold text-slate-900">{stat.value}</p>
            </div>
          ))}
        </div>

        <div className="card rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Active Diagnosis Stream</h3>
            <div className="flex gap-2">
              <button className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600">
                Filter
              </button>
              <button className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600">
                Export
              </button>
            </div>
          </div>
          <div className="mt-4 space-y-3 text-sm">
            <div className="rounded-2xl bg-slate-50 px-4 py-3">
              #CASE-9024 • PAT-8812 • Chest pain, shortness of breath
            </div>
            <div className="rounded-2xl bg-slate-50 px-4 py-3">
              #CASE-9023 • PAT-4209 • Severe headache, light sensitivity
            </div>
          </div>
        </div>
      </div>

      <div className="card rounded-3xl p-6">
        <h3 className="text-sm font-semibold">Explainable AI</h3>
        <p className="mt-3 text-3xl font-semibold">94.2%</p>
        <p className="text-xs text-emerald-600">Very High</p>
        <div className="mt-4 space-y-3 text-xs text-slate-600">
          <p>Symptoms detected: Migraine Cluster, Photophobia, Nausea, Neck Stiffness</p>
          <ol className="list-decimal pl-5">
            <li>Vascular Patterns</li>
            <li>CSF Biomarkers</li>
            <li>Differential Elimination</li>
          </ol>
        </div>
        <button className="mt-6 w-full rounded-2xl bg-blue-600 py-3 text-sm font-semibold text-white">
          Validate Diagnosis
        </button>
      </div>
    </div>
  );
}

function AdminEmergencyMonitoring() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-3xl font-bold">Emergency Case Monitoring</h2>
          <p className="text-sm text-slate-500">
            Real-time tracking of high-risk medical emergencies across all zones.
          </p>
        </div>
        <div className="flex gap-2">
          <button className="rounded-2xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600">
            Refresh Data
          </button>
          <button className="rounded-2xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
            New Case
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {[
          { label: "Active Emergencies", value: "24" },
          { label: "Critical High Risk", value: "8" },
          { label: "Avg. Response Time", value: "4m 12s" }
        ].map((stat) => (
          <div key={stat.label} className="card rounded-2xl p-5">
            <p className="text-xs text-slate-500">{stat.label}</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="card rounded-3xl p-4">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="py-2">Case ID</th>
              <th>Patient</th>
              <th>Symptoms</th>
              <th>Risk</th>
              <th>Location</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {[
              { id: "#EM-9021", name: "John Doe", symptom: "Chest Pain, Shortness of breath", risk: "High", loc: "Zone A - ICU North" },
              { id: "#EM-9025", name: "Jane Smith", symptom: "Severe Trauma, Bleeding", risk: "High", loc: "Zone C - Emergency Entry" },
              { id: "#EM-9028", name: "Robert Brown", symptom: "Seizure, Unconscious", risk: "Medium", loc: "Zone B - Neuro Ward" }
            ].map((row) => (
              <tr key={row.id} className="border-t border-slate-100">
                <td className="py-3 font-semibold text-blue-600">{row.id}</td>
                <td>{row.name}</td>
                <td>{row.symptom}</td>
                <td>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    row.risk === "High"
                      ? "bg-rose-100 text-rose-700"
                      : "bg-amber-100 text-amber-700"
                  }`}>
                    {row.risk} Risk
                  </span>
                </td>
                <td>{row.loc}</td>
                <td>
                  <button className="rounded-full bg-rose-600 px-3 py-1 text-xs font-semibold text-white">
                    Alert Doctor
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
