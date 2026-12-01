# Day 27 — CI บน GitHub Actions จริง (เตรียมไว้ ยังไม่ได้รันบน Actions)

**สรุปตรง ๆ: ตอนเขียนไฟล์นี้ยังไม่มี workflow ไหนของ Day 25–27 เคยรันบน GitHub** สิ่งที่ทำไว้แล้วคือเตรียมให้ push แล้วรันได้ และลดโอกาสแดงด้วยสิ่งที่ตรวจล่วงหน้าได้ ผลจริงของ Actions จดที่หัวข้อ `[จดหลังดูหน้า Actions]` ด้านล่าง ตอนนี้ยังว่าง

## เตรียมอะไรไว้
- **จำลอง CI ด้วย checkout สดจาก GitHub** (clone commit `b3994d0` ลงโฟลเดอร์ใหม่ แล้วรันคำสั่งตาม workflow ทีละ step ใน VM): day20 unit 66 ข้อ + build ผ่าน, day25 unit 137 ข้อ + `ci:e2e` 19 ข้อผ่าน, day26 unit 139 + e2e mock 19 + contract-check 20/20 + e2e-real 8/8 (กับตัวจำลอง real-like) ผ่าน ข้อที่จำลองไม่ได้: `npx playwright install --with-deps chromium` (ใน VM ลงไม่ได้ ใช้ chromium ที่มีอยู่แล้วแทน), runner จริงของ GitHub, การ cache npm, สิทธิ์และเครือข่ายของ runner
- **`check-workflows.mjs`** ตรวจ workflow แบบ static: yaml อ่านได้, `paths` มีตัวเอง (แก้ workflow แล้ว trigger ตัวเอง) และโฟลเดอร์ของวัน, มี `workflow_dispatch`, `permissions: contents: read`, `timeout-minutes`, working-directory และ cache-dependency-path มีจริงใน repo, `npm run X` มี script ใน package.json, รัน playwright หลังติดตั้ง chromium, action pin เป็น `@vN`, ไม่ใช้ `npm install` แทน `npm ci`, upload path อยู่ในโฟลเดอร์ของ workflow
- **เทสต์ 17 ข้อ** (`npm test`): workflow ปกติผ่าน, yaml พัง, ทำให้พัง 12 แบบต้องจับได้ตามรหัสที่คาด, baseline snapshot ผลตรวจ workflow จริงทุกไฟล์ใน repo (`test/__snapshots__/baseline.json`), และเช็กว่าสำเนาใน `day*/ci/` เหมือนไฟล์ใน `.github/workflows/`
- **ทำให้ตัวตรวจพัง 10 แบบ จับได้ 10/10** (แก้เงื่อนไขในโค้ดตัวตรวจทีละจุดแล้วดูว่าเทสต์ล้ม) รอบนี้จับได้ครบรอบแรก
- **`ci/day27.yml`**: workflow ที่รัน `npm ci` + `npm test` ของโฟลเดอร์นี้ (ตรวจ workflow ของตัวเองด้วย) trigger เมื่อแก้ `day27-ci/**`, `day*/ci/*.yml` หรือไฟล์ตัวเอง
- **`red-test.patch`**: แก้ 1 บรรทัดใน spec ของ Day 26 ให้ล้ม ลองกับ checkout สดแล้ว ล้ม 1 จาก 139 ข้อ ใช้ทดลองให้ CI แดงบน branch แยก

## ที่เจอระหว่างเตรียม
- **gofmt FAIL ใน Day 8 เมื่อวาน น่าจะเป็นเพราะ CRLF ไม่ใช่โค้ดผิด**: ไฟล์ Go ในเครื่องคุณเป็น CRLF (`git ls-files --eol` บอก index เป็น `lf` แต่ working tree เป็น `crlf`) ส่วน Actions เช็กเอาต์บน Linux จะเป็น LF จึงน่าจะผ่าน ยืนยันได้ตอน workflow ของ day13 (มี `gofmt -l`) รันบน Actions ยังไม่ได้เปลี่ยน config ของ git เพราะ `.gitattributes` ทั้ง repo กระทบทุกไฟล์ ถ้าอยากแก้ถาวร เป็นเรื่องที่ต้องตัดสินใจ
- **day25.yml และ day26.yml ยังไม่อยู่ใน `.github/workflows/`** (มีแค่ day13, day14, day15, day20, github-actions) ต้องวางก่อน GitHub จะอ่าน
- **ตัวตรวจ baseline แจ้งสิ่งที่ค้างของ workflow เดิม**: day13/14/15 ไม่มี `workflow_dispatch`, `github-actions.yml` (Day 9) ไม่มี timeout และ paths ไม่ครอบตัวเอง จดไว้ใน baseline ว่าเป็นที่ค้าง ยังไม่ได้แก้เพราะไม่ใช่งานวันนี้ และเคยรันมาแล้ว
- **ยังไม่รู้สถานะจริงของ workflow เดิมบน Actions**: ผมลองอ่านหน้า Actions ของ repo จากฝั่งผม ได้แค่ day09 กับ day13 #1 ไม่มีวันที่และสถานะ (ข้อมูลน่าจะเก่าหรือไม่ครบ) และ Chrome ของคุณเชื่อมไม่ได้ตอนนั้น จึงยืนยันไม่ได้ว่า day13/14/15/20 เขียวหรือแดง ให้ดูเองที่หน้า Actions

## ขั้นตอนวัน Day 27 (ทำหลังคุณสั่ง "เอา code ขึ้น git")
1. วางไฟล์: คัดลอก `day25-angular/ci/day25.yml`, `day26-angular/ci/day26.yml`, `day27-ci/ci/day27.yml` ไปที่ `.github/workflows/` (ผมเขียนผ่าน device_bash ได้ ไม่ต้องผ่าน commit_files)
2. ที่ `day27-ci`: `npm ci` แล้ว `npm test` (ต้องผ่าน 17 ข้อ) และ `node check-workflows.mjs ..` (ดูผลทุกไฟล์)
3. commit + push ผ่าน Fork ไฟล์ workflow ใหม่ trigger ตัวเองตาม `paths`
4. ดูหน้า Actions อ่าน log ทุก step ที่แดง แก้ทีละจุดจนเขียว สิ่งที่คาดว่าอาจพัง: ลง chromium (`--with-deps`), เวลา runner, พอร์ต 8090/4310/8091, cache npm
5. ทดลองให้แดง: สร้าง branch ใหม่ `ci-red-experiment` ใช้ `git apply day27-ci/red-test.patch` commit push ดูว่า day26 แดงที่ step `npm run test:ci` แล้วลบ branch
6. จดผลที่ `[จดหลังดูหน้า Actions]` พร้อมเวลารัน และสิ่งที่แก้

## ผลบน Actions
`[จดหลังดูหน้า Actions]`

## วิธีรัน
```
cd day27-ci
npm ci
npm test                     # 17 ข้อ
npm run check                # ตรวจ workflow ทุกไฟล์ใน repo (day*/ci และ ..)
npm run test:update          # อัปเดต baseline หลังตั้งใจเปลี่ยนผลตรวจ ดู diff ก่อน commit
```
