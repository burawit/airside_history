# แบบฟอร์มบันทึกประวัติ (ลับ) — กรอกออนไลน์

หน้าเว็บ (GitHub Pages) ให้พนักงานกรอกข้อมูล **แบบฟอร์มบันทึกประวัติ** สำหรับขอบัตรรักษาความปลอดภัยท่าอากาศยาน
ข้อมูลบันทึกลง Google Sheet ของหน่วยงาน แล้วเจ้าหน้าที่นำไปพิมพ์ลงแบบฟอร์มกระดาษ

- ข้อ 1–27 เรียงตามแบบฟอร์มกระดาษ ช่องที่มีข้อมูลอยู่แล้ว (ชื่อ วันเกิด เลขบัตร วันออก/หมดอายุบัตร เบอร์โทร ที่อยู่)
  เติมให้อัตโนมัติเป็นสีฟ้าอ่อน ผู้กรอกแค่ตรวจและกรอกช่องที่เหลือ
- ข้อ 24 เลือก **ที่อยู่ตามที่อยู่ปัจจุบัน** หรือ **ใช้ที่อยู่ใหม่**
- ข้อ 26 แผนที่: กด "ใช้ตำแหน่งปัจจุบันของฉัน" ขณะอยู่บ้าน หรือวางพิกัด / ลิงก์ Google Maps → เก็บเป็น lat, long
- บันทึกซ้ำได้ (แก้ไขข้อมูลเดิม) — 1 คน = 1 แถวในชีต Responses

## ข้อมูลส่วนบุคคล

- **หน้าเว็บล็อกไว้ด้วยรหัสเข้าใช้งาน** ต้องกรอกรหัสก่อนจึงเห็นรายชื่อ — เซิร์ฟเวอร์ตรวจรหัสทุกครั้ง
  รหัสเก็บใน Script Properties ของ Apps Script (`ACCESS_CODE`) **ไม่อยู่ใน repo** ตัวพิมพ์เล็ก/ใหญ่ไม่มีผล
  กรอกรหัสผิดหลายครั้งระบบหยุดรับ 10 นาที
- **หน้าเว็บไม่มีข้อมูลส่วนบุคคล** (repo เป็น public) รายชื่อโหลดจาก Apps Script และแสดงแค่ชื่อ อักษรแรกของนามสกุล
  และเลขบัตรแบบปิดบัง `x-xxxx-xxxxx-12-3`
- ข้อมูลของแต่ละคนจะเปิดได้ก็ต่อเมื่อกรอก **เลขบัตรประชาชนเต็ม 13 หลัก** ที่ตรงกับรายชื่อ กรอกผิดหลายครั้งระบบหยุดรับ 10 นาที
- ไฟล์รายชื่อ `airside_people_seed.csv` **ห้ามใส่ใน repo** (`.gitignore` กันไฟล์ .csv / .xlsx ไว้แล้ว)
- Google Sheet เป็นของเจ้าหน้าที่ ไม่ต้องแชร์ให้ใคร

## ตั้งค่าครั้งแรก

### 1. Google Sheet + Apps Script (หลังบ้าน)

1. สร้าง Google Sheet ใหม่ในบัญชีบริษัท ตั้งชื่อเช่น `บันทึกประวัติ Airside ปี 70`
2. เมนู **Extensions → Apps Script** ลบโค้ดเดิม วางเนื้อหาไฟล์ `apps-script/Code.gs` แล้วกด Save
3. เลือกฟังก์ชัน `setup` → **Run** → อนุญาตสิทธิ์ (Review permissions → เลือกบัญชี → Advanced → Go to … → Allow)
   ระบบสร้างชีต **People** และ **Responses**
4. กลับไปที่ Sheet เลือกแท็บ **People** → **File → Import → Upload** → เลือก `airside_people_seed.csv`
   → Import location: **Replace current sheet** → Import data
   (ตรวจว่าคอลัมน์ `id` เป็นเลข 13 หลักครบ ไม่กลายเป็น 3.52E+12 — ถ้าเป็น ให้ Format → Number → Plain text แล้ว import ใหม่)
5. ตั้งรหัสเข้าใช้งาน: ใน Apps Script กด **Project Settings (⚙️)** → เลื่อนลงที่ **Script Properties** →
   **Add script property** → Property: `ACCESS_CODE` · Value: รหัสที่จะแจ้งพนักงาน → **Save script properties**
   (เปลี่ยนรหัสภายหลังแก้ค่าตรงนี้ได้เลย ไม่ต้อง deploy ใหม่ — ทุกคนต้องกรอกรหัสใหม่)
6. ใน Apps Script กด **Deploy → New deployment** → ⚙️ เลือก **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - กด Deploy แล้วคัดลอก **Web app URL** (ลงท้าย `/exec`)
7. เปิดไฟล์ `config.js` ใส่ URL ใน `API_URL: "https://script.google.com/macros/s/…/exec"`

> แก้ `Code.gs` ภายหลัง: **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy** (URL เดิม)
> ถ้าสร้าง New deployment ใหม่ URL จะเปลี่ยน ต้องแก้ `config.js` ด้วย

### 2. GitHub Pages (หน้าเว็บ)

1. ที่ github.com กด **New repository** ตั้งชื่อเช่น `airside_history` เลือก **Public**
   (GitHub Pages ฟรีใช้ได้กับ repo public — ไม่มีข้อมูลส่วนบุคคลใน repo นี้)
2. ใน Terminal บนเครื่อง:

   ```bash
   cd ~/Downloads/airside_history        # หรือย้ายโฟลเดอร์ไปไว้ ~/Documents ก่อนก็ได้
   git init -b main
   git add .
   git status                             # ตรวจว่าไม่มีไฟล์ .csv / .xlsx หลุดเข้าไป
   git commit -m "แบบฟอร์มบันทึกประวัติ ออนไลน์"
   git remote add origin git@github.com:burawit/airside_history.git
   git push -u origin main
   ```

3. ใน repo: **Settings → Pages** → Source: **Deploy from a branch** → Branch: **main** / **/(root)** → Save
4. รอ 1–2 นาที หน้าเว็บอยู่ที่ `https://burawit.github.io/airside_history/`
5. ทดสอบ: เปิดหน้าเว็บ กรอกรหัสเข้าใช้งาน เลือกชื่อตัวเอง กรอกเลขบัตร กรอกให้ครบ แล้วบันทึก → ดูแถวใหม่ในชีต **Responses**

ถ้า `API_URL` ว่าง หน้าเว็บทำงานใน **โหมดทดลอง** (รหัสเข้าใช้งาน `demo` · รายชื่อตัวอย่าง 2 คน ไม่บันทึกอะไร) ใช้ลองหน้าตาได้ก่อนตั้งค่าหลังบ้าน

## การใช้งานประจำ

- ส่งลิงก์หน้าเว็บ **พร้อมรหัสเข้าใช้งาน** ให้พนักงาน (แยกส่งคนละข้อความได้ยิ่งดี) ในรายการชื่อจะมีป้าย **✓ บันทึกแล้ว** สำหรับคนที่กรอกแล้ว
- เพิ่มคน: เพิ่มแถวในชีต People (คอลัมน์ `id` เป็นข้อความ 13 หลัก) — ไม่ต้อง deploy ใหม่
- เฉพาะท่าใดท่าหนึ่ง: ตั้ง `AIRPORT_FILTER: "ทชร"` ใน `config.js` (คอลัมน์ `airports` มี ทชม / ทชร / ทลป)
- นำข้อมูลไปพิมพ์ลงแบบฟอร์ม: ดาวน์โหลดชีต Responses (File → Download → .xlsx) แล้วใช้สคริปต์เติมแบบฟอร์ม PDF

## ไฟล์

| ไฟล์ | หน้าที่ |
|---|---|
| `index.html` `styles.css` `app.js` | หน้าเว็บ (ข้อ 1–27) |
| `config.js` | URL ของ Apps Script, ชื่อท่าอากาศยาน, ตัวเลือก |
| `apps-script/Code.gs` | หลังบ้าน: `people` (รายชื่อแบบปิดบัง) · `lookup` (เลขบัตรเต็ม → ข้อมูลเดิม) · `submit` (บันทึก/แก้ไข) |

ชีต **People**: `id, title, first_th, last_th, first_en, last_en, sex, dob, nationality, id_issue, id_expiry, phone,
address, postcode, airports, division, position` (วันที่เป็น ค.ศ. `yyyy-mm-dd`)

ชีต **Responses**: `id, name, updated_at, save_count` ตามด้วย `f1_title … f27_certify` (ชื่อคอลัมน์ขึ้นต้นด้วยเลขข้อในแบบฟอร์ม)
