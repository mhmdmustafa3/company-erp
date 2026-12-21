# نظام إدارة الشركة

## التشغيل
1. اعمل مشروع مجاني على supabase.com.
2. SQL Editor: الصق `schema.sql` كله واضغط Run.
3. Project Settings > API: انسخ الرابط ومفتاح anon في `config.js`.
4. على GitHub: اعمل repository، ارفع الملفات، ثم Settings > Pages > Deploy from branch (main).
5. في Supabase > Authentication > URL Configuration: حط رابط GitHub Pages في Site URL و Redirect URLs.
6. جوجل: Authentication > Providers > Google، وحط Client ID و Secret من Google Cloud Console.
7. سجّل حسابك، وبعدين خليه أدمن من SQL Editor:

       update profiles set is_admin = true where email = 'you@example.com';

8. اعمل refresh، وادخل كل قسم وحط له باسورد من "إعدادات الإدارة".

## ملاحظات
- أي حد يقدر يعمل حساب، لكن مش هيشوف بيانات أي قسم من غير الباسورد.
- تغيير باسورد القسم بيلغي دخول كل الموظفين ليه لحد ما يكتبوا الجديد.
- الكاميرات: المتصفح مش بيشغّل RTSP. حط رابط صفحة البث (https) من شركة الكاميرات أو جهاز التسجيل.
