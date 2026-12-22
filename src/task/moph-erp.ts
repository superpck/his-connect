import dayjs from '../utils/dayjs';
import { sendingToMoph, updateHISAlive, checkAdminRequest, updateAdminRequest, taskFunction, getHospitalConfig, sendingError } from "../middleware/moph-refer";
import { opdTimeService } from "./service-time";
import hisModel from './../routes/his/hismodel';
import { Knex } from 'knex';
import { getIP } from "../utils/utils";
import { detectRuntimeEnvironment, osDetail } from '../utils/utils';
const packageJson = require('../../package.json');

const dbConnection = require('../plugins/db');
let db: Knex = dbConnection('HIS');
const hisProvider = process.env.HIS_PROVIDER || '';
const hisVersion = process.env.HIS_VERSION || '';
const hospcode = process.env.HOSPCODE || '';
let hospitalConfig: any = null;

export const sendBedOccupancy = async (dateProcess: any = null) => {
  hospitalConfig = await getHospitalConfig();

  let whatUTC = Intl?.DateTimeFormat().resolvedOptions().timeZone || '';
  let currDate: any;

  // ประมวลหลัง 1 ชั่วโมงเสมอ
  if (whatUTC == 'UTC' || whatUTC == 'Etc/UTC') {
    currDate = dayjs().locale('th').add(7, 'hours').subtract(1, 'hours').startOf('hour').format('YYYY-MM-DD HH:mm:ss');
  } else {
    currDate = dayjs().locale('th').subtract(1, 'hours').startOf('hour').format('YYYY-MM-DD HH:mm:ss');
  }

  dateProcess = dateProcess ? dayjs(dateProcess).locale('th').startOf('hour').format('YYYY-MM-DD HH:mm:ss') : null;
  let dateIPD = dateProcess || currDate;
  let opdResult = null;
  let wardResult = await sendBedOccupancyByWard(dateIPD);
  let clinicResult = await sendBedOccupancyByClinic(dateIPD);
  // let [clinicResult, wardResult] = await Promise.all([
  //   sendBedOccupancyByClinic(dateIPD),
  //   sendBedOccupancyByWard(dateIPD),
  // ]);

  let dateOpd = dateProcess || currDate; // เฉพาะ OPD Visit
  do {
    [opdResult] = await Promise.all([
      sendOpdVisitByClinic(dateOpd)
    ]);
    dateOpd = dayjs(dateOpd).add(1, 'day').format('YYYY-MM-DD');
  } while (dateOpd <= currDate);

  console.log('-'.repeat(70));
  return { clinicResult, wardResult, opdResult };
}

const sendBedOccupancyByWard = async (date: any) => {
  try {
    const occupancy_date = dayjs(date).locale('th').endOf('hour').format('YYYY-MM-DD HH:mm:ss');
    let rows: any = await hisModel.concurrentIPDByWard(db, date);
    if (rows && rows.length) {
      rows = rows.map((v: any) => {
        return {
          ...v, occupancy_date,
          date: dayjs(date).format('YYYY-MM-DD'),
          hospcode,
          his: hisProvider || ''
        };
      });
      const result: any = await sendingToMoph('/save-occupancy-rate-by-ward', rows);
      console.log(dayjs().format('HH:mm:ss'), 'send Occ Rate by ward', date, result.status || '', result.message || '', rows.length, 'rows');
    }
    console.log('-'.repeat(70));
    return rows;
  } catch (error) {
    sendingError({
      route_name: 'sendBedOccupancyByWard', error_code: error.status || '500',
      error_message: error.message || ''
    });
    console.error(dayjs().format('HH:mm:ss'), 'sendBedOccupancy error by ward', date, error.message);
    console.log('-'.repeat(70));
    return false;
  }
}

const sendBedOccupancyByClinic = async (date: any) => {
  try {
    let rows: any = await hisModel.concurrentIPDByClinic(db, date);
    if (rows && rows.length) {
      rows = rows.map(v => {
        return { ...v, date, hospcode, his: hisProvider || '' };
      });
      const result: any = await sendingToMoph('/save-occupancy-rate-by-clinic', rows);
      console.log(dayjs().format('HH:mm:ss'), 'send Occ rate by clinic', date, result.status || '', result.message || '', rows.length, 'rows');
    }
    return rows;
  } catch (error) {
    sendingError({
      route_name: 'sendBedOccupancyByClinic', error_code: error.status || '500',
      error_message: error.message || ''
    });
    console.error(dayjs().format('HH:mm:ss'), 'sendBedOccupancy by clinic error', date, error.message);
    return false;
  }
}

const sendOpdVisitByClinic = async (date: any) => {
  try {
    let rows: any = await hisModel.sumOpdVisitByClinic(db, date);
    if (rows && rows.length) {
      rows = rows.map((v: any) => {
        return {
          ...v, hospcode, his: hisProvider || ''
        };
      });
      const result: any = await sendingToMoph('/save-sum-opd-visit-by-clinic', rows);
      console.log(dayjs().format('HH:mm:ss'), 'send Sum OPD visit by clinic', date, result.status || '', result.message || '', rows.length, 'rows');
    }
    return rows;
  } catch (error) {
    sendingError({
      route_name: 'sendOpdVisitByClinic', error_code: error.status || '500',
      error_message: error.message || ''
    });
    console.error(dayjs().format('HH:mm:ss'), 'sendSumOpdVisit by clinic error', date, error.message);
    return false;
  }
}

export const mophErpProcessTask = async () => {
  let result: any = await taskFunction('MOPH-ERP');
  // console.log('taskFunction', result);

  result = await taskFunction('sql', {
    function_name: 'getWard',
    his_name: hisProvider, his_version: hisVersion || ''
  });
  console.log('taskFunction', result);
  if (result?.statusCode == 200 && result?.row?.sql_string) {
    const sqlString = result.row.sql_string?.trim();
    console.log('get ward sql:', sqlString);
    if (sqlString) {
      try {
        let rows: any;
        const whereVariables = normalizeSqlWhereVariable(result.row?.sql_where_variable);
        if (/^db\s*\(/.test(sqlString)) {
          let queryBuilder = new Function('db', '"use strict"; return (' + sqlString + ');')(db);
          queryBuilder = applyWhereToBuilder(queryBuilder, whereVariables);
          console.log('queryBuilder 1:', queryBuilder.toSQL().toNative());
          rows = await queryBuilder; // execute dynamic knex builder
        } else {
          const { sql, bindings } = appendWhereClause(sqlString, whereVariables);
          console.log('queryBuilder 2:', db.raw(sql, bindings).toSQL().toNative());
          rows = bindings.length ? await db.raw(sql, bindings) : await db.raw(sqlString);
        }
        console.log(Array.isArray(rows) ? rows.length : rows);
      } catch (error) {
        console.error('execute sql_string error', error.message);
      }
    }
    // const rows = result?.data || [];
    // let wardResult: any;
    // if (rows && rows.length) {
    //   const wardRows = rows.map((v: any) => {
    //     return { ...v, hospcode: process.env.HOSPCODE || '' };
    //   });
    //   wardResult = await sendingToMoph('/save-ward', wardRows);
    //   console.log(dayjs().format('HH:mm:ss'), 'mophErpProcessTask sendWardName', wardResult.status || '', wardResult.message || '', wardRows.length);
    // }
  }
}

export const sendWardName = async () => {
  try {
    let rows: any = await hisModel.getWard(db);
    if (rows && rows.length) {
      rows = rows.map(v => {
        return { ...v, hospcode: process.env.HOSPCODE || '' };
      });
      const result: any = await sendingToMoph('/save-ward', rows);
      console.log(dayjs().format('HH:mm:ss'), 'sendWardName (1)', result.status || '', result.message || '', rows.length, 'rows');
      console.log('-'.repeat(70));
      return result;
    } else {
      console.log(dayjs().format('HH:mm:ss'), 'sendWardName (2)', 'No ward data');
      console.log('-'.repeat(70));
      return { statusCode: 200, message: 'No ward data' };
    }
  } catch (error) {
    sendingError({
      route_name: 'sendWardName (3)', error_code: error.status || '500',
      error_message: error.message || ''
    });
    console.error(dayjs().format('HH:mm:ss'), 'getWard error', error.message);
    console.log('-'.repeat(70));
    return [];
  }
}

export const sendBedNo = async () => {
  let result: any;
  let countBed = 0;
  try {
    if (typeof hisModel.countBedNo === 'function') {
      result = await hisModel.countBedNo(db);
      countBed = result?.total_bed || 0;
    }

    let error = '';
    let times = 0;
    let startRow = countBed < 500 ? -1 : 0; // น้อยกว่า 500 แถว ส่งครั้งเดียว
    const limitRow = 500;
    let sentResult = [];
    do {
      let rows: any = await hisModel.getBedNo(db, null, startRow, limitRow);
      if (rows && rows.length) {
        rows = rows
          .filter((row: any) => row.wardcode != null && row.wardcode != '')
          .map((v: any) => {
            return {
              ...v, hospcode: hospcode,
              hcode5: hospcode.length == 5 ? hospcode : null,
              hcode9: hospcode.length == 9 ? hospcode : null
            };
          });
        result = await sendingToMoph('/save-bed-no', rows);
        if (result?.status != 200 && result?.statusCode != 200) {
          error = result?.message || result?.status || result?.statusCode || null;
        }
        sentResult.push({ startRow, limitRow, rows: rows.length, result });
      }
      startRow += limitRow;
      times++;
    } while (startRow < countBed && countBed != 0);
    console.log(dayjs().format('HH:mm:ss'), `sendBedNo ${countBed} rows (${times} times)`, error);
    console.log('-'.repeat(70));
    return { statusCode: 200, sentResult };
  } catch (error: any) {
    sendingError({
      route_name: 'sendBedNo', error_code: error.status || '500',
      error_message: error.message || ''
    });
    console.log(dayjs().format('HH:mm:ss'), 'getBedNo error', error.message);
    console.log('-'.repeat(70));
    return { statusCode: error.status || 500, message: error.message || error };
  }
}

export const updateAlive = async () => {
  const ipServer: any = getIP();
  try {
    const apiEnv = await detectRuntimeEnvironment();
    const os = await osDetail();

    let data = {
      api_date: global.apiStartTime,
      server_date: dayjs().format('YYYY-MM-DD HH:mm:ss'),
      hospcode,
      version: packageJson.version || '',
      subversion: packageJson.subVersion || '',
      port: process.env.PORT || 0,
      ip: ipServer?.ip,
      host_type: apiEnv || 'host',
      nodejs: process.version || '',
      platform: os.platform || '',
      os_version: (os?.release? (os.release + ' '):'') + os.version,
      his: hisProvider, ssl: process.env?.SSL_ENABLE || 0,
    };
    const result: any = await updateHISAlive(data);
    const status = result.status == 200 || result.statusCode == 200 ? true : false;
    if (status) {
      console.log(dayjs().format('HH:mm:ss'), '✅ Sent API Alive status result', result.status || '', result.statusCode || '', result?.message || '');
    } else {
      console.error(dayjs().format('HH:mm:ss'), '❌ Sent API Alive status result', result.status || '', result.statusCode || '', result?.message || '');
    }
    console.log('-'.repeat(70));
    return result;
  } catch (error: any) {
    sendingError({
      route_name: 'updateAlive', error_code: error.status || '500',
      error_message: error.message || ''
    });
    console.error(dayjs().format('HH:mm:ss'), '❌ Sent API Alive status error:', error?.status || error?.statusCode || '', error?.message || error || '');
    console.log('-'.repeat(70));
    return [];
  }
}

export const erpAdminRequest = async () => {
  try {
    const result: any = await checkAdminRequest();
    const rows = result?.rows || result?.data || [];
    if (rows && rows.length > 0) {
      let requestResult: any;
      for (let row of rows) {
        if (row.request_type == 'bed') {
          requestResult = await sendBedNo();
          console.log(dayjs().format('HH:mm:ss'), 'ERP admin request get bed no.', requestResult?.statusCode || requestResult?.status || '', requestResult?.message || '');
        } else if (row.request_type == 'ward') {
          requestResult = await sendWardName();
          console.log(dayjs().format('HH:mm:ss'), 'ERP admin request get ward name.', requestResult?.statusCode || requestResult?.status || '', requestResult?.message || '');
        } else if (row.request_type == 'alive') {
          requestResult = await updateAlive();
          console.log(dayjs().format('HH:mm:ss'), 'ERP admin request send alive status.', requestResult?.statusCode || requestResult?.status || '', requestResult?.message || '');
        } else if (row.request_type == 'occupancy') {
          requestResult = await sendBedOccupancy();
          console.log(dayjs().format('HH:mm:ss'), 'ERP admin request occupancy', requestResult?.statusCode || requestResult?.status || '', requestResult?.message || '');
        } else if (row.request_type == 'opdservicetime') {
          requestResult = await opdTimeService();
          console.log(dayjs().format('HH:mm:ss'), 'ERP admin request OPD Service time', requestResult?.statusCode || requestResult?.status || '', requestResult?.message || '');
        }
        const updateResult = await updateAdminRequest({
          request_id: row.request_id,
          status: requestResult?.statusCode == 200 || requestResult?.status == 200 ? 'success' : `failed ${requestResult?.status || requestResult?.statusCode || ''}`,
          isactive: 0
        });
        console.log(dayjs().format('HH:mm:ss'), 'ERP admin request update status', updateResult?.statusCode || updateResult?.status || '', updateResult?.message || '');
      }
    } else {
      console.log(dayjs().format('HH:mm:ss'), 'No admin request', result.status || result?.statusCode || '', result?.data?.message || result?.message || '');
    }
    console.log('-'.repeat(70));
    return result;
  } catch (error: any) {
    sendingError({
      route_name: 'erpAdminRequest', error_code: error.status || '500',
      error_message: error.message || ''
    });
    console.log(dayjs().format('HH:mm:ss'), 'Admin Request error', error.message);
    // console.log(dayjs().format('HH:mm:ss'), 'API Alive error', error.message);
    console.log('-'.repeat(70));
    return [];
  }
}

function getCode9(hcode: string = hospcode) {

}

function normalizeSqlWhereVariable(input: any): Record<string, any> {
  if (!input) {
    return {};
  }

  if (typeof input === 'string') {
    try {
      const parsed = JSON.parse(input);
      return typeof parsed === 'object' && parsed ? parsed : {};
    } catch (_error) {
      return {};
    }
  }

  if (typeof input === 'object') {
    return input;
  }

  return {};
}

function applyWhereToBuilder(queryBuilder: any, whereVariables: Record<string, any>) {
  if (!queryBuilder || typeof queryBuilder.where !== 'function') {
    return queryBuilder;
  }

  Object.entries(whereVariables).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return;
    }
    const column = toSnakeCase(key);
    queryBuilder.where(column, value);
  });

  return queryBuilder;
}

function appendWhereClause(sqlString: string, whereVariables: Record<string, any>) {
  const activeFilters = Object.entries(whereVariables).filter(([_, value]) => value !== undefined && value !== null && value !== '');
  if (!activeFilters.length) {
    return { sql: sqlString, bindings: [] };
  }

  const hasWhere = /\bwhere\b/i.test(sqlString);
  const bindings: any[] = [];
  const conditions = activeFilters.map(([key, value]) => {
    bindings.push(value);
    return `${toSnakeCase(key)} = ?`;
  });

  const clause = conditions.join(' AND ');
  const separator = hasWhere ? ' AND ' : ' WHERE ';
  return { sql: sqlString + separator + clause, bindings };
}

function toSnakeCase(value: string) {
  if (!value) {
    return value;
  }

  return value.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}
