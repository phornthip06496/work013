# Student Space — เชื่อมต่อ Supabase

เว็บระบบประวัติส่วนตัวและจัดเก็บเอกสารนักศึกษา (HTML/CSS/JS + Supabase Auth, Database, Storage)

## ตั้งค่า (ทำครั้งเดียว)
1. สร้าง Project ที่ https://supabase.com แล้วเปิด SQL Editor > New query
2. (ทำให้แล้ว) รัน supabase_schema.sql สร้างตาราง, RLS, bucket student-files แบบ Private
3. Authentication > Sign In / Providers > Email: ปิด "Confirm email"
4. (ทำให้แล้ว) config.js ใส่ Project URL และ Publishable key เรียบร้อย
5. สร้างบัญชีผู้ใช้ที่ Authentication > Users > Add user (ติ๊ก Auto Confirm User)
   - นักศึกษา: อีเมล = <รหัสนักศึกษา>@studentspace.app  เช่น 66309010001@studentspace.app
   - ผู้ดูแล:   admin123@studentspace.app  (ตั้งรหัสผ่านใหม่ที่คาดเดายาก อย่างน้อย 8 ตัวอักษร)
6. ตั้งสิทธิ์ admin โดยรันใน SQL Editor:
   update public.user_roles set role = 'admin'
   where user_id = (select id from auth.users where email = 'admin123@studentspace.app');

## วิธี Login
- ช่องชื่อผู้ใช้ใส่ "รหัสนักศึกษา" หรือ "admin123" หรืออีเมลเต็มก็ได้
- สิทธิ์ admin ถูกตรวจที่ฐานข้อมูล (RLS + ตาราง user_roles) ไม่ใช่ใน JavaScript

## อัปขึ้น GitHub Pages
อัปโหลดทุกไฟล์ (ยกเว้นคู่มือ .docx ถ้าไม่ต้องการ) > Settings > Pages > Deploy from branch > main / root
