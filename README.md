# 𝐵𝑜𝑑𝑎 — المساعد العربي

موقع ثابت جاهز للنشر على GitHub Pages كما هو، من غير أي بناء.

## النشر (خطوتين)

1. اعمل ريبو **عام** جديد، وارفع كل الملفات اللي جنب الملف ده في جذر الريبو
   (`index.html`، `assets/`، `logo.svg`، `favicon-32.png`، `icon-192.png`، `icon-512.png`،
   `apple-touch-icon.png`، `manifest.webmanifest`، `sw.js`).
2. من Settings → Pages اختار Branch: `main` و Folder: `/ (root)` ثم Save.

اللينك هيطلع بالشكل ده: `https://<username>.github.io/<repo>/`

## ملاحظات

- الموقع بيقرا صفحات ويكيبيديا وDuckDuckGo مباشرة من المتصفح (CORS)، وبيستخدم خدمات AI مجانية
  من غير حساب ولا مفتاح، فممكن توقف في أي وقت.
- الأيقونة في تاب المتصفح هي `logo.svg` (ونفس اللوجو في الهيدر).
- `manifest.webmanifest` + `sw.js` بيخلوا الصفحة تتثبت كتطبيق وتفتح fullscreen.
- لو الريبو في subfolder، الملفات كلها بمسارات نسبية فمفيش حاجة تتغير.
