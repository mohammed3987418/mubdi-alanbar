// يمنع عرض الموقع داخل إطار في موقع آخر (Clickjacking). GitHub Pages لا يتيح ترويسة frame-ancestors.
if (self !== top) {
  document.documentElement.hidden = true;
  try { top.location.replace(self.location.href); } catch { /* الإطار معزول، فتبقى الصفحة مخفية */ }
}
