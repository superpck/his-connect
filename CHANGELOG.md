# 3.12.0-beta ** pre-release
## Feature
  - เพิ่มการเชื่อมข้อมูลกับระบบ MOPH Kiosk device และ MOPH Kiosk Application
  - ปรับ serverOption ให้รองรับ Fastify 5
  - ลบโค้ด mqtt ออก (เตรียมเปลี่ยนไปใช้ Socket.IO แทน)
  - ลบ dependency fastify-ws ที่ไม่ได้ใช้งาน
  - Update package
  - ยกเลิกการใช้ Model ISOnline ไปใช้ HIS แทน
  - เพิ่มการส่ง cmi

# 3.11.6
## Feature
  - เพิ่มตัวแปร SEND_SERVICE_TIME=true | false ใน config file
  - แก้ไข sql ของ HIS
  - เพิ่มการ request process ในหน้า Admin
  - รับ request opd service time ให้ process โดยไม่ต้องเวลา
  - แก้ไขข้อผิดพลาด `Incorrect DATE value: ''` ใน `/opd-service` ของ HOSxP v4

# 3.11.5
## Feature
  - เพิ่มการส่งข้อมูลระยะเวลาผู้ป่วยนอก
  - ปรับตารางการ select time ของแพทย์ และการจ่ายยา

# 3.11.4
## Bug fix
  - แก้ปัญหา connect MySQL/MariaDB ไม่ได้ (Unknown system variable 'max_execution_time') ในบางเครื่อง โดยตรวจ vendor/version ของ DB ก่อนตั้งค่า query timeout ฝั่ง server (MySQL >= 5.7.8 ใช้ max_execution_time, MariaDB >= 10.1.1 ใช้ max_statement_time, รุ่นเก่ากว่าข้ามการตั้งค่า)

# 3.11.3
## Feature
  - ปรับการ Request token จากส่วนกลาง
  - ปรับการ Connect Oracle
  - ปิดการใช้งาน mqtt
  - Update package
  - ตรวจสอบการ Connect DB และ API Key exist ก่อนการทำงาน

# 3.11.2
## Feature
  - ปรับ SQL getPerson ให้เข้ากับ PgSQL
  - ตรวจสอบการ run ผ่าน Docker
  - Update nodejs เป็น version 24.22.1 ใน Docker
  - เพิ่ม git.io ของ his connect
  - ปรับ Docker script

# 3.11.1
## Feature
  - ย้ายการ select data ของ isonline ไปที่ his model
  - เพิ่มการ get person, service, admission โดย hn, vn, an แบบ array ครั้งละ 50 rows เพื่อลดการ select หลายครั้งใน HIS

# 3.11.0
## Feature
  - ลบ Route และ Model ระบบ IsOnline v.2 ออก เพื่อเพิ่มความปลอดภัย
  - เพิ่มการตรวจสอบการเข้าใช้งานจาก PHER+ ก่อนออก token ใช้งาน
  - เปลี่ยน raw sql ของบาง provider เพื่อป้องกัน sql injection
  - ลบ route และ model ที่ไม่ได้ใช้งาน
  - ปรับ SQL รองรับแฟ้ม accident
  - Update package

# 3.10.3
## Feature
  - เพิ่มการ Compress json ขารับ request เพื่อลดการใช้ bandwidth
  - เพิ่มการตรวจสอบ IP ต้นทาง ด้วย client-ip ใน Headers
  - เพิ่ม sql util เพื่อใช้สร้าง function แยกตามประเภทฐานข้อมูล

# 3.10.2
## Feature
  - ปรับ script ให้ docker pull ใหม่ทุกครั้งที่ restart
  - เพิ่มการ Compress data ก่อนส่งส่วนกลาง
  - เพิ่ม Timeout เพื่อป้องกันการ response ช้าจาก server
  - ปรับการ run first task ให้ delay 10sec. เพื่อให้ระบบ init ให้ครบทุกคำสั่ง
  - เพิ่มการ run watchtower เพื่อ update docker 03:50 ของทุกวัน

# 3.10.1
## Feature
  - เพิ่มการส่ง Error ไปยังส่วนกลาง
  - แก้ไขกรณีที่บาง function error แล้วทำให้ function ต่อไปไม่ทำงาน
  - ปรับการแสดงผลการส่ง Error ไปยังส่วนกลาง
  - ปรับ esModuleInterop

# 3.10.0
## Feature
  - เพิ่มระบบตรวจสอบการส่ง Appointment ไปยัง MOPH Alert
  - เพิ่มการส่งข้อมูล Service จาก nRefer ไปยังหมอพร้อม

# 3.9.9
## Feature
  - เพิ่มการส่งข้อมูล Vital sign ไปยัง nRefer กรณีเปิดใช้งาน MOPH IoT Data hub
  - เพิ่มการส่งข้อมูล Appointment ไปยัง nRefer กรณีเปิดใช้งาน MOPH Alert for appointment
  - ปรับการ getWard

# 3.9.8
## Feature
  - ปรับ sql สำหรับ HospitalOS V.4
  - draft visit model สำหรับ MOPH IoT
  - draft appointment model สำหรับ MOPH Alert
  - ลบ file ที่ไม่ถูกใช้งาน
  - remove unused route (PCC, QDrug)
  - ปรับ SQL ของ HIS
  - ปรับการ detect Error ให้แสดง message
  - เพิ่มการ Return src ใน header
  - แก้ไขการตรวจสอบ allowed client IP

# 3.9.7
## Feature
  - ปรับ SQL getReferOut, getReferResult, getProviderDr, sumReferOut ให้รองรับ Pg, MSSQL
  - เปลี่ยน count('bedno.bedno as total_bed') เป็น count({ total_bed: 'bedno.bedno' })
  - ปรับ https ให้ใช้ protocol http1
  - ปรับ sql getWard ให้ใช้ std_code แยกจำนวนเตียง
  - ปรับ SQL ให้รองรับ whereIn Array
  - ตรวจสอบเวลาในการส่ง Alert ความพึงพอใจ
  - เพิ่มการตรวจสอบ Config ส่วนกลางก่อนดำเนินการ

# 3.9.6
## Feature
  - Update HospitalOS เปลี่ยนไป query ใน view แทน Table จริง
  - ปรับ Query ให้รองรับ Hospcode 5 หรือ 9 หลัก
  - ปรับ SQL ที่รองรับ pgSQL
  - ปรับการ GetPerson ให้ return result แทน result[0] เนื่องจากใช้ knex ไม่ใช่ raw

# 3.9.5
## Feature
  - เพิ่มการ set ALLOW_API_SUBNET เพื่อให้ลูกข่ายใช้งานได้ ในกรณี Set private IP ไปตรงกับ IP ต่างประเทศ
  - ปรับ SQL HIS: iHospital
  - เพิ่มคำอธิบายในเอกสาร (Folder document)

# 3.9.4
## Feature
  - ปรับ SQL ให้ใช้ std code จาก ward กรณีไม่มีใน Bedno

# 3.9.3
## Feature
  - เพิ่มการตรวจสอบและคืนค่า Request process Bedno และ Ward
  - เพิ่มการบันทึก NodeJS version ใน Alive
  - ปรับ SQL ให้ใช้ std code จาก ward กรณีไม่มีใน Bedno

# 3.9.2
## Feature
  - ปรับ SQL ให้นับคงค้างตามรหัสมาตรฐาน กบรส.
  - Request process occpancy (เฉพาะส่วนกลาง)
  - เพิ่ม SQL ประเมินความพึงพอใจ HIS: JHCIS
  - เพิ่มการบันทึก occupancy_date เป็นเวลาสุดท้ายของข้อมูล

# 3.9.1
## Feature
  - ปรับ SQL getVisitForMophAlert ใน HIS iHospital ให้รองรับ IPD
  - Filter bedno ให้เลือกเฉพาะที่มี wardcode
## Bug Fix
  - SQL ไม่ได้ระบุ first() ในการนับจำนวน
  - ปรับ SQL ipt.spclty!= "" เป็น ipt.spclty!= '' เนื่องจาก pg ไม่รองรับ

# 3.9.0
## Feature
  - เพิ่ม Feature สำหรับการประเมินความพึงพอใจใน MOPH Alert
  - เพิ่มการส่งข้อมูลการรับบริการ getVisitForMophAlert เพื่อใช้ประเมินความพึงพอใจ
  - เพิ่ม SQL Lite เพื่อบันทึกข้อมูลการส่ง MOPH Alert
  - แก้ไขการส่ง MOPH Alert เป็นที่ละ 100 rows แทนตัวเดิมที่ส่งทีละ 500 rows

# 3.8.14
## Feature
  - เพิ่ม source HIS: VPM
  - เปลี่ยนตัวแปร Key ให้สอดคล้องกับ MOPH ERP
  - เพิ่ม getVisitForMophAlert
  - เพิ่มเงื่อนไขใน HOSxP ให้ sum เฉพาะ ward.ward_active=Y
  - ยกเลิกการส่ง spclty.name ใน HOSxP
  - ยกเลิกการประมวลผล OPD Visit ย้อนหลัง
  - ปรับ SQL HOSxP จากตาราง ipt_spclty เป็น spclty

# 3.8.13
## Feature
  - แก้ไข SQL สำหรับ HospitalOS กรณี return 204 และ 413
  - เพิ่มการกรอง bedno ให้ select เฉพาะ ward active
  - เพิ่มการตรวจสอบทะเบียนเตียง เพื่อส่งครั้งละ 500
  - เพิ่ม model ว่างๆ สำหรับ HI, HimPro, Mitnet, E-PIS
  - ปรับ Source HIS: HI
  - เพิ่ม source HIS: MIT Net
  - ปรับ source HIS: HOSxP ให้ get clinic ที่ spclty แทน ipt_spclty
  - เพิ่ม Group by แบบ Aggregate ใน Query ของ MOPH ERP
  - ปรับการ connection mssql
  
# 3.8.12
## Feature
  - แก้ไข SQL ให้รองรับหลาย vendor
  - เพิ่ม active ward
  - เพิ่มตรวจสอบประเภทเตียง
  - เพิ่มข้อความ status alive
  - เพิ่มการแสดง error message ใน API Alive
  - ปรับการทดสอบการเชื่อม DB

# 3.8.11
## Feature
  - เพิ่มการรับ Request จาก Admin
  - แก้ไข SQL ให้รองรับหลาย vendor
  - ส่งค่าวันที่ API Server 
  - เพิ่มการรับ Request จาก admin
  - ปรับ SQL สำหรับคงค้างพยาบาลใน HOSxP
  - เพิ่มการตรวจสอบ his provider เพื่อป้องกัน error toLowerCase()

# 3.8.10
## Feature
  - เพิ่มการ Update Alive
  - เพิ่มการ Get Bed No
  - เปลี่ยนการ get ip server ไปใช้ getIP() จากเดิมใช้ gateway

# 3.8.9
## Feature
  - เพิ่มการบันทึกรหัส Ward เพื่อแสดงชื่อ
  - เพิ่มรายงานอัตราการครองเตียงราย ward
  - เพิ่มรายงานจำนวนผู้ป่วย OPD + Admit
  - ปรับรายงาน OPD visit ให้ประมวลผลย้อนหลัง 1 เดือน ตอนตี 3

# 3.8.8
## Feature
  - เพิ่มการกำหนด charset ใน db.ts (เฉพาะ mysql)
  - เพิ่มการแสดงชื่อหน่วยงานเมื่อตรวจสอบ alive
  - เพิ่ม test HIS connect detail
  - Update package (2025.09.23-1)

# 3.8.7
## Feature
  - เพิ่ม path file config ในคำสั่ง dotenv
  - Update package สำหรับเชื่อมฐานข้อมูล pgSQL และ oracleDB
  - Update package อื่นๆ เพื่อปิดช่องโหว่ของระบบที่อาจจะเกิดขึ้นได้

# 3.8.6
## Feature
  - เพิ่มการติดตั้ง package mysql
  - ปรับให้ใช้ mysql จากเดิมบังคับให้เป็น mysql2 เพื่อให้สามารถใช้งานกับ mysql version 4 (16/7/2025)

# 3.8.5
## Feature
  - เพิ่มการตรวจสอบการทำงานของ API Service
  - เพิ่มการส่งข้อมูล nRefer กรณี IPD
  - เพิ่มการ connect oracleDB
  - เพิ่มการ get ข้อมูล GCS, E,V,M, O2Sat, Pupill

# 3.8.4
## Feature
  - nRefer: ปรับการ Get Provider council ใน JHCIS ให้ตรวจสอบตาม prename กรณีไม่ได้ระบุ council
  - nRefer: ปรับความถี่การ Autosend nRefer ตาม config

# 3.8.3
## Feature
  - เพิ่มการรายงานจำนวนการรับและส่ง Refer เพื่อแสดงใน nRefer

# 3.8.2
## Feature
  - เพิ่มการ get ข้อมูล Provider ใน JHCIS เพื่อเชื่อมข้อมูลไปยัง MOPH Refer
  - เพิ่มการตรวจสอบ encrypt ใน Connection ของ MSSQL
  - แก้ไข Docker ให้ใช้ image linux-latest

# 3.8.1
## BugFix
  - Refer: his_hosxpv3, his_hosxpv4 ระบุ . และ ptdiag => iptdiag
## Feature
  - IS: แก้ปัญหา pgsql โดยยกเลิก group by ovst.vn

# 3.8.0
## Feature
  - เพิ่มการเชื่อมข้อมูลไปยัง MOPH Refer
  - เพิ่มการตรวจสอบ error PID starting

# 3.7.5
## Feature
  - เพิ่มการส่ง Provider เพื่อเตรียมการเชื่อมกับ MOPH Refer
  - เพิ่มการรับ-ส่ง แบบ compress

# 3.7.4
## BugFix
  - แก้ไขการ select ข้อมูล refer ที่ไม่ใช่ HCode ของ รพ.

# 3.7.3
## Feature
  - เพิ่ม Image ของ Docker
  - ยกเลิกการ Upload lab hiv, cd4, amphetamine, log10 equivalence
  - แสดงผลการ connect HIS db หลัง run API
  - ตรวจสอบ config file ว่ามีหรือไม่ก่อนการทำงาน
  - เพิ่ม Driver MySQL2
  - แก้ไข DockerFile
  - update SQL HI (HIS Provider)

# 3.7.2
## Feature
  - เพิ่มการค้นหา Diag สำหรับ Service plan Sepsis (R651, R572)
  - Allow IP ที่กำหนดไว้ที่ config file
  - add HA-OS รพ.นครปฐม

# 3.7.1
## Feature
  - เพิ่มการ Get ward name
  - เพิ่มการค้น Diag ด้วย VWXY
  - เพิ่มการ get person, visit ด้วย array
  - เพิ่มการ check authenticate บาง route ที่จำเป็น
  - เพิ่ม group by vn ในตาราง visit เพื่อให้ uniq row
  - เพิ่มรหัสและชื่อห้องตรวจในการ select visit

# 3.7.0
## Feature
  - Auto detect ชื่อ PM2 แทนการใช้ PM2-NAME ใน file config
  - ใช้ axios แทน http, request
  - ส่งค่า version, subVersion และ app name ไปยัง API server กลาง
  - ปรับระบบไปเรียกใช้ https
  - เพิ่ม req.user ในการตรวจสอบ Authen

# 3.6.2
## BugFix
  - Query HOSxP เปลี่ยน Query ให้รองรับ PgSQL
  - Query HOSxP เปลี่ยน an AS AN -> i.an AS AN

# 3.6.1
## Feature
  - ปรับ Query ของ IS จาก IFNULL เป็น CASE WHEN

# 3.6.0
## Feature
  - เพิ่มความปลอดภัยโดยการส่งค่า HIS Name และ API version

# 3.5.2
## Feature
  - IS: เพิ่ม Nation ใน getPerson จาก iHospital, JHCIS และ HOSxP

# 3.5.1
## Feature
  - Get refer out ด้วย VisitNo
  - เพิ่ม emrsoft ใน index.ts และ his.ts

# 3.5.0
## Feature
  - เปลี่ยน Route ไปใช้เป็น HIS แทน refer, isonline
  - เพิ่มการ return status, ok ใน index เพื่อรองรับ isonline

# 3.4.3
## Feature
  - เพิ่มการส่งออก local ward code กรณี Refer
  - เพิ่ม mkhospital ใน isonline

# 3.4.2
## Feature
  - เพิ่ม HIS emrsoft

# 3.4.1
## Feature
  - ปรับตัวแปร TABLE_SCHEMA -> table_schema
  - เพิ่มการใส่ " ใน config

# 3.4.0
## Feature
  - สามารถกำหนดให้ API run โดยใช้ protocol https ได้
  - เพิ่มการใช้รหัสห้องตรวจ, ตึกผู้ป่วย และรหัสแพทย์ ตาม local code
  - เปลี่ยนจาก config.default เป็น config.example
  - Remove used route

# 3.3.5
## Feature
  - เปลี่ยนคำสั่งการส่งส่วนกลางจาก http ไปใช้ axios เพื่อให้ง่ายต่อการเชื่อมโยง
  - เปลี่ยน url ที่รับข้อมูลจาก http://203.157.103.33:8080/nrefer เป็น https://nrefer.moph.go.th/apis เพื่อเพิ่มความปลอดภัย
  - ยกเลิกตัวแปรที่ไม่จำเป็นใน file config

# 3.3.4
## Feature
  - เพิ่มการ Connect Oracle, MSSql

# 3.3.3
## Feature
  - แก้ไข charSet เป็น charset
  - set charset เฉพาะ MySQL

# 3.3.2 - 2023.02.02-01
## Feature
  - เพิ่มการ Login ด้วย Keycode จาก Server กระทรวง

# 3.3.1 - 2023.01.31-01
## Feature
  - เพิ่ม HIS iHospital

# 3.3.1 - 2023.01.30-01
## Feature
  - remove alert-node เนื่องจาก windows มักมีปัญหา

# 3.3.1 - 2023.01.24-01
## Feature
  - แก้ไข Bug การแจ้งเตือน Unauthorize

# 3.3.0 - 2023.01.20-01
## Feature
  - ปรับให้รองรับการรับ Request จากระบบ PHER+

# 3.2.2 2022-08-06
## Feature
  - ISOnline เพิ่ม save-lib-hosp สำหรับบันทึกข้อมูล Lib เฉพาะสถานพยาบาล
  - JHCIS: Get DrugAllergy จากตาราง personalergic
  - เพิ่มการ select ข้อมูล IPD กรณีรับ Refer จากวันที่จำหน่าย
  - เปลี่ยนการ select admission จาก p.person_id เป็น i.hn ใน HOSxP
  - admission เพิ่ม local ward name ทั้ง WARDADMITNAME และ WARDDISCHNAME
  - เปลี่ยนการ select รหัสสิทธิ์ จาก ipd.pttype_std1 เป็น ipd.pttype_std2 ใน iHospital

# 3.2.1 2022-07-31
## Feature
  - Get Drug allergy
  - แก้ไขการ select ข้อมูล Refer result (Refer In)

# 3.2.0 2022-06-25
## Feature
  - update package
  - แก้ไขการ select ผล Lab

# 3.1.8 - 2020.12.05-01
## Feature
  - เพิ่มการลบข้อมูล IS

# 3.1.7 - 2020.11.12-01
## Feature
  - nRefer: แก้ไข bug PMK เพิ่มเงื่อนไข REFERTYPE=2
  - ISOnline: add test ISDB
  - ISOnline: แก้ไขการ select ฐาน HOSxP โดยไม่แปลง Code

# 3.1.6 - 2020.10.15-01

## BugFix:
  >> none

## Feature
  - show environtment

# 3.1.3 - 2020.09.23-01

## BugFix:
  >> none

## Feature
    - แก้ไขให้อ่านข้อมูล IS Online ที่หน่วยงานจากการใช้ตัวแปร db เป็น global.dbISOnline

# 3.1.3 - 2020.09.21-01

## BugFix:
  >> none

## Feature
    - เพิ่มการส่งข้อมูลเข้าสู่ระบบ CUP Data center
