"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkConfig = checkConfig;
const fs = require('node:fs');
const path = require("path");
const dbConnection = require('../plugins/db');
const dayjs_1 = __importDefault(require("dayjs"));
const configFile = path.join(__dirname, '../../config');
async function checkConfig() {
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
            date = result.rows?.[0]?.date;
        }
        else if (dbClient === 'mssql') {
            date = result.recordset?.[0]?.date;
        }
        else if (dbClient === 'oracledb') {
            date = result[0]?.[0]?.date;
        }
        else {
            date = result[0]?.[0]?.date;
        }
        console.info(`   🔗 PID:${process.pid} >> HIS DB server '${dbClient}' connected, date/time on DB server:`, (0, dayjs_1.default)(date).format('YYYY-MM-DD HH:mm:ss'), ', Query Timeout:', queryTimeout, 'sec');
        await verifyHospcode(global.dbHIS);
        return true;
    }
    catch (error) {
        console.error(`   ❌ PID:${process.pid} >> HIS DB server '${dbClient}' connect error: `, error.message, ', Query Timeout:', queryTimeout, 'sec');
        process.exit(1);
    }
};
async function verifyHospcode(db) {
    const hospcode = process.env.HOSPCODE;
    if (!hospcode || ![5, 9].includes(hospcode.length)) {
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
    }
    else {
    }
}
async function checkConfigFile() {
    if (fs.existsSync(configFile)) {
        console.info((0, dayjs_1.default)().format('HH:mm:ss'), `✅ config file exist. (PID:${process.pid})`);
    }
    else {
        console.error((0, dayjs_1.default)().format('HH:mm:ss'), `❌ config file not found. (PID:${process.pid})`);
        process.exit(1);
    }
}
