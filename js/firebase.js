import { initializeApp, deleteApp } from "../vendor/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "../vendor/firebase-firestore-lite.js";
import { initializeAuth, connectAuthEmulator, browserSessionPersistence, inMemoryPersistence }
  from "../vendor/firebase-auth.js";
import { firebaseConfig } from "./firebase-config.js";

// للاختبار المحلي فقط: http://localhost:PORT/?emu=1
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
if (local && new URLSearchParams(location.search).has("emu")) sessionStorage.setItem("emu", "1");
const emulator = local && sessionStorage.getItem("emu") === "1";

export const configured = emulator || !firebaseConfig.apiKey.startsWith("PUT_");
const config = emulator ? { apiKey: "demo", projectId: "demo-anbar" } : firebaseConfig;

const app = initializeApp(config);
export const db = getFirestore(app);
if (emulator) connectFirestoreEmulator(db, "127.0.0.1", 8080);

function authFor(instance, persistence) {
  const auth = initializeAuth(instance, { persistence });
  if (emulator) connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  return auth;
}
// تنتهي الجلسة بإغلاق المتصفح لأن الحاسوب قد يكون مشتركًا
export const openAuth = () => authFor(app, browserSessionPersistence);

// تطبيق ثانوي مؤقت: ينشئ حساب موظف دون إخراج المدير من جلسته
export async function withTempAuth(work) {
  const temp = initializeApp(config, "temp-" + Date.now());
  try { return await work(authFor(temp, inMemoryPersistence)); } finally { await deleteApp(temp); }
}
