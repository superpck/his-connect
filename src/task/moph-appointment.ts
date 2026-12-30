import dayjs from '../utils/dayjs';
console.log(dayjs().format('HH:mm:ss'), 'Start MOPH Appointment Task');

import { Knex } from 'knex';
import { sendingToMoph, getHospitalConfig, sendingError } from '../middleware/moph-refer';
import hisModel from './../routes/his/hismodel';
const dbConnection = require('../plugins/db');
const cacheDbModule = require('../plugins/cache-db');
let db: Knex = dbConnection('HIS');
let hospitalConfig: any = null;
let cacheDb: Knex | null = null;
let _cacheOk = true; // set to false if better-sqlite3 fails to load

function resolveCacheDb(): Knex | null {
  if (!_cacheOk) return null;
  if (!cacheDb) {
    cacheDb = cacheDbModule.getCacheDb ? cacheDbModule.getCacheDb() : null;
    if (!cacheDb) {
      _cacheOk = false;
    }
  }
  return cacheDb;
}

// สร้างตาราง appointment_sent ถ้ายังไม่มี
async function createAppointmentTable() {
  if (!_cacheOk) return;
  const cache = resolveCacheDb();
  if (!cache) return;
  try {
    const hasTable = await cache.schema.hasTable('appointment_sent');
    if (!hasTable) {
      await cache.schema.createTable('appointment_sent', (table) => {
        table.increments('id').primary();
        table.string('vn', 50).notNullable();
        table.string('clinic', 50).notNullable();
        table.date('date_serv');
        table.date('apdate');
        table.string('hn', 50);
        table.timestamp('sent_at').defaultTo(cache.fn.now());
        table.unique(['vn', 'clinic']);
        table.index(['date_serv']);
      });
      console.log(dayjs().format('HH:mm:ss'), 'Created appointment_sent table');
    }
  } catch (error) {
    _cacheOk = false;
    console.error('Error creating appointment_sent table:', error.message);
    console.error('[SQLite] Cache disabled. Fix: run "npm rebuild better-sqlite3" in the app directory.');
  }
}

// ลบข้อมูลย้อนหลัง 2 วัน
async function cleanOldRecords() {
  if (!_cacheOk) return;
  const cache = resolveCacheDb();
  if (!cache) return;
  try {
    const twoDaysAgo = dayjs().subtract(2, 'days').format('YYYY-MM-DD');
    const deleted = await cache('appointment_sent')
      .where('date_serv', '<', twoDaysAgo)
      .delete();
    if (deleted > 0) {
      console.log(dayjs().format('HH:mm:ss'), `Cleaned ${deleted} old records before ${twoDaysAgo}`);
    }
  } catch (error) {
    console.error('Error cleaning old records:', error.message);
  }
}

// ตรวจสอบว่าข้อมูลถูกส่งไปแล้วหรือยัง
async function isAlreadySent(vn: string, clinic: string): Promise<boolean> {
  if (!_cacheOk) return false;
  const cache = resolveCacheDb();
  if (!cache) return false;
  try {
    const record = await cache('appointment_sent')
      .where({ vn, clinic })
      .first();
    return !!record;
  } catch (error) {
    console.error('Error checking sent record:', error.message);
    return false;
  }
}

// บันทึกประวัติการส่ง
async function markAsSent(row: any) {
  if (!_cacheOk) return;
  const cache = resolveCacheDb();
  if (!cache) return;
  try {
    await cache('appointment_sent')
      .insert({
        vn: row.seq || row.vn,
        clinic: row.clinic,
        date_serv: row.date_serv,
        apdate: row.apdate,
        hn: row.hn
      })
      .onConflict(['vn', 'clinic'])
      .merge();
  } catch (error) {
    console.error('Error marking as sent:', error.message);
  }
}

const process = async (date: any = null) => {
  // สร้างตารางและลบข้อมูลเก่า
  await createAppointmentTable();
  await cleanOldRecords();

  hospitalConfig = await getHospitalConfig();
  let isAlertAppointment = false;
  if (hospitalConfig && hospitalConfig?.configure && hospitalConfig.configure?.moph_appointment){
    isAlertAppointment = hospitalConfig.configure?.moph_appointment?.alert_after_service == 1 || hospitalConfig.configure?.moph_appointment?.alert_before == 1 ? true : false;
  }
  if (!isAlertAppointment) {
    console.error(dayjs().format('HH:mm:ss'), 'MOPH Alert for Appointment Process: Appointment Service Disabled');
    return false;
  }

  date = date || dayjs().subtract(30, 'minutes').format('YYYY-MM-DD');
  console.log('');
  const result = await getData(date);
  console.log('-'.repeat(70));
  return result;
}

async function getData(date: string) {
  try {
    date = dayjs(date).format('YYYY-MM-DD');
    let opdVisit = await hisModel.getAppointment(db, 'visit_date', date);
    if (opdVisit.length > 0) {
      console.log(dayjs().format('HH:mm:ss'), 'MOPH Appointment Process Date:', date, 'Found Records:', opdVisit.length);
      let skippedCount = 0;
      let sentResult: any[] = [];
      for (let row of opdVisit) {
        for (const key in row) {
          if (key !== key.toLowerCase()) {
            row[key.toLowerCase()] = row[key];
            delete row[key];
          }
        }
        row.clinic = row?.clinic || row?.cliniccode;
        row.seq = row.vn || row.seq;
        row.date_serv = dayjs(row.visit_date || row.date_serv).isValid() ? dayjs(row.visit_date || row.date_serv).format('YYYY-MM-DD') : null;
        row.apdate = dayjs(row.apdate).isValid() ? dayjs(row.apdate).format('YYYY-MM-DD') : null;
        row.hospcode = hospitalConfig.hospitalcode || row.hospcode;
        row.hospcode9 = hospitalConfig.code9 || row.hcode9;

        // ตรวจสอบว่าส่งไปแล้วหรือยัง
        const alreadySent = await isAlreadySent(row.seq, row.clinic);
        if (alreadySent) {
          skippedCount++;
          continue;
        }

        const result = await sendingToMoph('/save-appointment', row);
        sentResult.push(result);
        
        // บันทึกประวัติการส่ง
        if (result.ok || result.statusCode === 200) {
          await markAsSent(row);
        }
      };
      console.log(dayjs().format('HH:mm:ss'), 'MOPH Appointment Sent:', sentResult.length, 'Skipped:', skippedCount);
      // console.log(dayjs().format('HH:mm:ss'), 'MOPH Appointment Sent VN:', opdVisit[0].seq, sentResult.message || sentResult);
      console.log(dayjs().format('HH:mm:ss'), 'MOPH Appointment Process Date:', date, 'Sent Records:', sentResult.length, '/', opdVisit.length);
    } else {
      console.log(dayjs().format('HH:mm:ss'), 'MOPH Appointment Process Date:', date, 'No Records Found');
    }
  } catch (error: any) {
    sendingError({
      route_name: 'moph-appointment', error_code: error.status || '500',
      error_message: error.message || ''
    });
    console.error(dayjs().format('HH:mm:ss'), 'MOPH Appointment Process Error:', error.message || error);
    return error;
  }
}

export default { process };