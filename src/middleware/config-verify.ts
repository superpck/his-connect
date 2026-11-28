const fs = require('node:fs');
import path = require('path');

const dbConnection = require('../plugins/db');
import { Knex } from 'knex';
import dayjs from 'dayjs';

const configFile = path.join(__dirname, '../../config');

export async function checkConfig() {
  await checkConfigFile();
  await testConnectHIS();
  await checkConfigKey();
}

const testConnectHIS = async () => {
  const dbClient = process.env.HIS_DB_CLIENT;
  const queryTimeout = Number(process.env.QUERY_TIMEOUT_SEC || 30);
  try {
    global.dbHIS = await dbConnection('HIS');

    let sql = '';
    switch (dbClient) {
      case 'oracledb':
        sql = 'SELECT CURRENT_TIMESTAMP AS "date" FROM dual';
        break;
      case 'mssql':
        sql = 'SELECT SYSDATETIME() AS date';
        break;
      default:
        sql = 'SELECT NOW() as date';
    }

    const result = await global.dbHIS.raw(sql);
    let date;
    if (dbClient === 'pg' || dbClient === 'postgres' || dbClient === 'postgresql') {
      // PostgreSQL returns { rows: [...] }
      date = result.rows?.[0]?.date;
    } else if (dbClient === 'mssql') {
      // MSSQL returns { recordset: [...] }
      date = result.recordset?.[0]?.date;
    } else if (dbClient === 'oracledb') {
      // Oracle returns [[row], metadata]
      date = result[0]?.[0]?.date;
    } else {
      // MySQL returns [rows, fields]
      date = result[0]?.[0]?.date;
    }

    console.info(`   🔗 PID:${process.pid} >> HIS DB server '${dbClient}' connected, date/time on DB server:`, dayjs(date).format('YYYY-MM-DD HH:mm:ss'), ', Query Timeout:', queryTimeout, 'sec');

    await verifyHospcode(global.dbHIS);

    return true; // indicate success
  } catch (error) {
    console.error(`   ❌ PID:${process.pid} >> HIS DB server '${dbClient}' connect error: `, error.message, ', Query Timeout:', queryTimeout, 'sec');
    process.exit(1);
  }
}

async function verifyHospcode(db: Knex) {
  const hospcode = process.env.HOSPCODE;
  if (!hospcode || ![5,9].includes(hospcode.length)) {
    console.error(`   ❌ PID:${process.pid} >> Invalid HOSPCODE: ${hospcode}`);
    process.exit(1);
  }

  const his = process.env.HIS_PROVIDER || null;
  if (!his) {
    console.error(`   ❌ PID:${process.pid} >> HIS_PROVIDER is not set`);
    process.exit(1);
  }

  console.log('   📌 HIS Provider:', his);
  console.log('   📌 HOSPCODE:', hospcode);

  if (his.toLowerCase().includes('hosxp')) {
    const result = await db('opdconfig').select('hospitalcode').first();
    const hospcodeConfig = result ? result.hospitalcode : null;
    if (!hospcodeConfig || hospcodeConfig !== hospcode) {
      console.error(`   ❌ PID:${process.pid} >> HOSPCODE is not set or does not match in configuration file`);
      process.exit(1);
    }
  }
}

async function checkConfigKey() {
  const apiKey = process.env.NREFER_APIKEY || process.env.MOPH_ERP_APIKEY || null;
  if (!apiKey || apiKey.includes('กรุณา')) {
    console.error('❗Invalid API Key, please set NREFER_APIKEY or MOPH_ERP_APIKEY in config file');
    process.exit(1);
  } else {
    // console.info('✅ API Key is valid');
  }
}

async function checkConfigFile() {
  if (fs.existsSync(configFile)) {
    console.info(dayjs().format('HH:mm:ss'), `✅ config file exist. (PID:${process.pid})`);
  } else {
    console.error(dayjs().format('HH:mm:ss'), `❌ config file not found. (PID:${process.pid})`);
    process.exit(1);
  }
}
