import dayjs from '../utils/dayjs';
import { Knex } from 'knex';
import axios from 'axios';
import { toLowerColumnName, gzip } from '../utils/utils';
import { getNReferToken } from '../middleware/authenticate';
import { sendingError } from '../middleware/moph-refer';

import * as fs from 'fs/promises';
import * as path from 'path';

import hisModel from './../routes/his/hismodel';
const dbConnection = require('../plugins/db');
let db: Knex = dbConnection('HIS');

const isSendTimeService: boolean = process.env.SEND_SERVICE_TIME?.trim().toLowerCase() !== 'false';

let token: string;
const sendUrl = process.env.NREFER_API_URL || 'https://nrefer.moph.go.th/api/his';

export const opdTimeService = async (date: any = null) => {
  if (!isSendTimeService) {
    console.log(dayjs().format('HH:mm:ss'), 'opdTimeService is disabled by SEND_SERVICE_TIME=false');
    return false;
  }
  date = date || dayjs().subtract(25, 'hours').format('YYYY-MM-DD');
  console.log('date >>>'+date);
  return opdVisit(date);
  //return opdVisit('2026-12-25');
}

const opdVisit = async (date: any) => {
  try {
    const result = await hisModel.getService(db, 'date_serv', date);
    console.log(dayjs().format('HH:mm:ss'), 'Get opd time service', date, result.length)

    if (result && result.length > 0) {
      // convert column names to lower case
      let rows = await toLowerColumnName(result);
      // sort rows by time_serv in ascending order
      rows = rows.sort((a: any, b: any) => (a.time_serv > b.time_serv ? 1 : -1));

      // get list of vn from rows
      const vnList = rows.map((item: any) => item.vn);

      // initialize result arrays for stage and diagnosis
      let resultStage: any[] = [];
      let opdDiagnosis: any[] = [];

      // loop ครั้งละ 200 vn
      const chunkSize = 200;
      for (let i = 0; i < vnList.length; i += chunkSize) {
        const chunk = vnList.slice(i, i + chunkSize);

        // process each chunk
        // console.log('==> Processing chunk', i + 1, i / chunkSize + 1, chunk.length);
        const { rowsStage, rowsDx } = await getOpdVisitTimestamp(chunk);
        resultStage.push(...rowsStage);
        opdDiagnosis.push(...rowsDx);
      }

      resultStage = await toLowerColumnName(resultStage);
      opdDiagnosis = await toLowerColumnName(opdDiagnosis);

      let data: any[] = [];
      for (let row of rows) {
        let opd_visit_timestamp = resultStage.filter((item: any) => item.vn === row.vn && item.stage_code != 'SERVICE');

        const time_finished = row?.er_leave_datetime || row?.disc_date_er || null;
        row.opd_clinic_type = time_finished ? 'E' : 'G'; // กรณีมีเวลาใน ER ให้ถือว่าเป็น Case ER

        if (!row?.time_finished) {
          let timeService: any = resultStage.filter((item: any) => item.vn === row.vn && item.stage_code === 'SERVICE')
            .sort((a, b) => (a.time_check > b.time_check ? -1 : 1));
          row.time_finished = timeService.length > 0 ? timeService[0].time_end : null;
        }

        // กรณีไม่พบในตาราง Times
        if (!row?.time_finished) {
          row.time_finished = time_finished;
        }

        const diagnosis_opd = opdDiagnosis.filter((item: any) => item.vn === row.vn);
        const date_serv = dayjs(row.date_serv).format('YYYY-MM-DD');
        let visit = {
          visit_id: row.hospcode + '-' + (row.vn || row.seq),
          hospcode: row.hospcode || process.env.HOSPCODE,
          vn: row.vn || row.seq,
          visit_date: date_serv,
          time_regis: dayjs(date_serv + ' ' + row.time_serv).format('YYYY-MM-DD HH:mm:ss'),
          time_finished: row.time_finished,
          service_type: row.typein,
          triage_level: row.triage_level || row.emergency || row.triage || null,
          clinic: row?.clinic_code || row?.clinic || null,
          clinic_code: row.clinic_local_code,
          clinic_name: row.clinic_local_name || row.clinic_name || null,
          clinic_code_standard: row.clinic_code || null,
          clinic_type: row.clinic_type || row.opd_clinic_type || 'G',
          result_code: row?.type_out || row.typeout || null,
          result_code_local: row.result_code_local || null,
          opd_visit_timestamp, diagnosis_opd
        };
        const rowBytes = Buffer.byteLength(JSON.stringify(visit), 'utf8');
        data.push({ ...visit, rowBytes });
      }
      const resultSent = await sendMoph(data);
      // console.log(resultSent);
      return resultSent;
    }
    return true;
  } catch (error: any) {
    console.error('==> opdTimeService', `Error processing OPD visit for date: ${date}`, error);
    sendingError({
      route_name: 'opdTimeService/opdVisit', error_code: error.status || '500',
      error_message: error.message || ''
    });
    return false;
  }

  async function getOpdVisitTimestamp(vn: string[]) {
    let rowsStage: any[] = [];
    let rowsDx: any[] = [];
    try {
      // search stage
      rowsStage = await hisModel.opdVisitTime(db, vn);

      // search opd diagnosis
      rowsDx = await hisModel.getDiagnosisOpd(db, vn);
    } catch (error) {
      console.error('getOpdVisitTimestamp (2)', error.message || error);
      sendingError({
        route_name: 'getOpdVisitTimestamp', error_code: error.status || '500',
        error_message: error.message || ''
      });
    } finally {
      return { rowsStage, rowsDx };
    }
  }



async function sendMoph(rows: any[]) {
  if (!rows || rows.length === 0) return 0;

  let requestFile = '';
  let responseFile = '';
  let currentChunk = 0;
  let currentUrl = '';

  try {
    token = await getNReferToken();
    if (!token) throw new Error('Failed to get NRefer token');

    const url = `${sendUrl}/service-time/save-service-time`;
    currentUrl = url;

    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      'Content-Encoding': 'gzip'
    };

    const sentResult = [];
    const chunkSize = 200;

    // โฟลเดอร์หลัก สามารถกำหนดผ่าน Environment ได้
    const logRoot = process.env.OPD_TIME_LOG_DIR || 'logs/opd-time';

    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      currentChunk = Math.floor(i / chunkSize) + 1;

      // วันที่และเวลาที่ส่งจริง
      const sentAt = dayjs();
      const dateFolder = sentAt.format('YYYY-MM-DD');
      const timePrefix = sentAt.format('HHmmss_SSS');

      // สร้างโฟลเดอร์ตามวันที่
      const dailyFolder = path.join(logRoot, dateFolder);
      await fs.mkdir(dailyFolder, { recursive: true });

      const chunkName = `chunk-${String(currentChunk).padStart(3, '0')}`;

      requestFile = path.join(
        dailyFolder,
        `${timePrefix}_${chunkName}_request.json`
      );

      responseFile = path.join(
        dailyFolder,
        `${timePrefix}_${chunkName}_response.json`
      );

      // JSON ที่จะส่ง
      const payload = { data: chunk };

      // บันทึก Request JSON ก่อน POST
      await fs.writeFile(
        requestFile,
        JSON.stringify(payload, null, 2),
        'utf8'
      );

      console.log('[OPD TIME] Request saved:', requestFile);
      console.log('[OPD TIME] Rows:', chunk.length);

      // GZIP
      const chunkGzip = await gzip(payload);

      console.log(
        '[OPD TIME] JSON Size:',
        (Buffer.byteLength(JSON.stringify(payload), 'utf8') / 1024).toFixed(2),
        'KiB'
      );

      console.log(
        '[OPD TIME] GZIP Size:',
        (chunkGzip.length / 1024).toFixed(2),
        'KiB'
      );

      // POST
      const response = await axios.post(url, chunkGzip, {
        headers,
        timeout: 120000
      });

      // บันทึก Response JSON
      const responseData = {
        sent_at: sentAt.format('YYYY-MM-DD HH:mm:ss'),
        url,
        http_status: response.status,
        chunk: currentChunk,
        rows: chunk.length,
        response: response.data
      };

      await fs.writeFile(
        responseFile,
        JSON.stringify(responseData, null, 2),
        'utf8'
      );

      console.log('[OPD TIME] Response saved:', responseFile);
      console.log('[OPD TIME] HTTP Status:', response.status);

      sentResult.push(response.data);
    }

    return sentResult;

  } catch (error: any) {

    console.error('==> sendMoph', error.response?.status || '', error.message || error);

    // บันทึก Error Response เพื่อให้ตรวจสอบย้อนหลังได้
    try {
      if (requestFile) {
        const errorData = {
          error_at: dayjs().format('YYYY-MM-DD HH:mm:ss'),
          url: currentUrl,
          chunk: currentChunk,
          http_status: error.response?.status || null,
          error_message: error.message || String(error),
          response: error.response?.data || null
        };

        await fs.writeFile(
          responseFile,
          JSON.stringify(errorData, null, 2),
          'utf8'
        );

        console.log('[OPD TIME] Error response saved:', responseFile);
      }
    } catch (fileError: any) {
      console.error('[OPD TIME] Cannot save error response:', fileError.message);
    }

    sendingError({
      route_name: 'opdTimeService',
      error_code: error.response?.status || error.status || '500',
      error_message: error.message || ''
    });

    return 0;
  }
}






}
