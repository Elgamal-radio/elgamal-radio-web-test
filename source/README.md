# الجمل راديو

موقع عربي مستقل للاستماع إلى القرآن الكريم، وقراءة المصحف والتفسير، ومتابعة الأذكار ومواقيت الصلاة والقبلة والقصص الصوتية. بعض الإعدادات والملاحظات تبقى على متصفح المستخدم ولا تغيّر الموقع عند الآخرين.

## التطوير

`npm ci` ثم `npm run build`. الناتج في `dist/`. للتجربة المحلية بعد البناء، استخدم `npm run preview`.

التلاوات من MP3Quran، والمواقيت من AlAdhan، والصوت من مصادره الخارجية. القصص ترتبط بخلاصة البودكاست المنشورة باسم الدكتور طارق السويدان؛ لا توجد تسجيلات صوتية معاد رفعها في هذا المشروع. حقوق محتوى المصادر محفوظة لأصحابها. إشعار نص المصحف يظهر في التطبيق.

---

## ملاحظات إعادة البناء

هذا المجلد هو الكود المصدري القابل للتعديل (مشروع Vite + React + TypeScript). ملفات `home-*.txt` في جذر المستودع هي التطبيق بعد البناء والضغط، ولا تُعدَّل يدويًا.

قبل البناء، ركّب ملفين منقسمين:

- `src/quran.ts` منقسم إلى `src/quran.ts.part1` … `part6` (لتجاوز حدود رفع الملفات). اجمعها بالترتيب:
  - على لينكس/ماك: `cat src/quran.ts.part1 src/quran.ts.part2 src/quran.ts.part3 src/quran.ts.part4 src/quran.ts.part5 src/quran.ts.part6 > src/quran.ts`
  - على ويندوز (CMD): `copy /b src\quran.ts.part1+src\quran.ts.part2+src\quran.ts.part3+src\quran.ts.part4+src\quran.ts.part5+src\quran.ts.part6 src\quran.ts`
- صورة الغلاف: `src/photos/cover.jpg.base64` → فكّها base64 إلى `src/photos/cover.jpg` (`base64 -d src/photos/cover.jpg.base64 > src/photos/cover.jpg` أو أي أداة فك Base64).

ثم: `npm install` ثم `npm run build`، وتخرج النسخة الجاهزة في `dist/`. سكربت `build-stage.py` يحوّل الناتج إلى ملفات النشر المضغوطة.

نص القرآن من مشروع تنزيل (tanzil.net)، والتلاوات والبث من mp3quran.net والمصادر الرسمية المذكورة داخل التطبيق.
