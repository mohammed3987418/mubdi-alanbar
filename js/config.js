// قوائم النظام. المفاتيح الإنكليزية مستخدمة في firestore.rules، فعدّل النص العربي فقط.
export const DISTRICTS = [
  "الرمادي", "الفلوجة", "هيت", "حديثة", "عنه", "راوة", "القائم", "الرطبة",
  "الكرمة", "الخالدية", "عامرية الفلوجة",
];
export const TRACKS = {
  sumo: "بطولة السومو",
  systems: "الأنظمة الإلكترونية",
  robots: "الروبوتات",
  challenge: "تحدّي حل المشاكل",
};
export const PROJECT_TRACKS = ["systems", "robots"]; // يُطلب فيهما مشروع، وتُقبل المشاركة الفردية
export const CATEGORIES = { school: "مدرسية", university: "جامعية", graduate: "متخرج" };
export const ENTITY_TYPES = { school: "مدرسة", university: "جامعة أو كلية", forum: "منتدى شباب ورياضة" };
export const ENTITY_CATEGORIES = {
  school: ["school"], university: ["university", "graduate"], forum: ["school", "university", "graduate"],
};
export const PROJECT_TYPES = { software: "سوفت وير", hardware: "هارد وير", both: "الاثنان معًا" };
export const SUMMARY = {
  problem: ["المشكلة", "ما الحاجة أو المشكلة التي يعالجها المشروع؟", 800],
  beneficiary: ["المستفيد", "من يستفيد من المشروع؟", 400],
  idea: ["فكرة العمل", "كيف يعمل المشروع؟", 1000],
  needs: ["متطلبات العرض", "ما الذي يحتاجه المشروع يوم العرض؟ كهرباء، إنترنت، مساحة…", 600],
};
export const EXPERIENCE = { beginner: "مبتدئ", intermediate: "متوسط", advanced: "متقدم" };
export const GRAD_YEARS = 2; // إذا غيّرتها، غيّرها أيضًا في validGradYear داخل firestore.rules

export const STATUS = {
  submitted: "مستلم",
  incomplete: "يحتاج إلى استكمال",
  verified: "لدى لجنة المحور",
  nominated: "لدى القسم للاعتماد",
  accepted: "مقبول",
  rejected: "غير مقبول",
};
export const ROLES = {
  admin: "مدير النظام",
  head: "رئيس المحور",
  committee: "عضو لجنة المحور",
  scientific: "عضو اللجنة العلمية",
  technical: "عضو اللجنة الفنية",
  department: "قسم شؤون الإبداع والابتكار",
  coordinator: "منسق قضاء",
};

export const PDF_MAX = 700 * 1024; // حد مستند Firestore هو ١ ميغابايت
export const IMAGE_TARGET = 230 * 1024;
