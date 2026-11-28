"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.mophAlertSurvey = void 0;
const dayjs_1 = __importDefault(require("../utils/dayjs"));
const moph_refer_1 = require("../middleware/moph-refer");
const hismodel_1 = __importDefault(require("./../routes/his/hismodel"));
const cache_db_1 = require("../plugins/cache-db");
const dbConnection = require('../plugins/db');
let db = dbConnection('HIS');
const hospcode = process.env.HOSPCODE || '';
const limitRow = 100;
let hospitalConfig = null;
let cacheInitialized = false;
const mophAlertSurvey = async (date = null) => {
    try {
        if (!cacheInitialized) {
            await (0, cache_db_1.initializeCacheDb)();
            cacheInitialized = true;
        }
        hospitalConfig = await (0, moph_refer_1.getHospitalConfig)();
        if (!hospitalConfig || !hospitalConfig?.hospital_satisfaction || hospitalConfig?.hospital_satisfaction != 1) {
            console.error((0, dayjs_1.default)().format('HH:mm:ss'), 'MOPH Alert Process Stop: Appointment Service Disabled');
            return false;
        }
        date = date ? (0, dayjs_1.default)(date).format('YYYY-MM-DD') : (0, dayjs_1.default)().subtract(2, 'hours').format('YYYY-MM-DD');
        await opdVisit(date);
        if ((0, dayjs_1.default)().format('HH:mm') < '02:00') {
            date = (0, dayjs_1.default)().subtract(1, 'hours').format('YYYY-MM-DD');
            await opdVisit(date);
        }
        console.log('-'.repeat(70));
    }
    catch (error) {
        (0, moph_refer_1.sendingError)({
            route_name: 'mophAlertSurvey', error_code: error.status || '500',
            error_message: error.message || ''
        });
        console.log((0, dayjs_1.default)().format('HH:mm:ss'), 'getVisitForMophAlert error', error.message);
        console.log('-'.repeat(70));
        return [];
    }
};
exports.mophAlertSurvey = mophAlertSurvey;
async function opdVisit(date = null) {
    let result = await hismodel_1.default.getVisitForMophAlert(db, date, true);
    const totalRows = result?.row_count || 0;
    if (totalRows === 0) {
        console.log((0, dayjs_1.default)().format('HH:mm:ss'), 'MOPH Alert survey: No opd visit data', date);
        return { statusCode: 200, date, message: 'No opd visit data' };
    }
    console.log((0, dayjs_1.default)().format('HH:mm:ss'), 'MOPH Alert survey: Total rows to process for date', date, ':', totalRows);
    let times = 0;
    let startRow = 0;
    let sentResult = [];
    do {
        const result = await getAndSend(date, startRow, limitRow);
        sentResult.push(result);
        times++;
        startRow += limitRow;
    } while (startRow < totalRows - 1);
    return sentResult;
}
async function getAndSend(date, startRow = -1, limitRow = 100) {
    let rows = await hismodel_1.default.getVisitForMophAlert(db, date, false, startRow, limitRow);
    if (rows && rows.length > 0) {
        const allVns = rows.map((row) => row.vn).filter((vn) => vn);
        const existingVns = await (0, cache_db_1.getExistingVns)(allVns, hospcode);
        console.log((0, dayjs_1.default)().format('HH:mm:ss'), 'Found', existingVns.length, '/', allVns.length, 'VNs already sent in cache');
        const filteredRows = rows.filter((row) => !existingVns.includes(row.vn));
        if (filteredRows.length === 0) {
            console.log((0, dayjs_1.default)().format('HH:mm:ss'), 'send moph alert', 'All VNs already sent.');
            return { statusCode: 200, message: 'All VNs already sent' };
        }
        console.log((0, dayjs_1.default)().format('HH:mm:ss'), 'Sending', filteredRows.length, 'new VNs to MOPH');
        const await_minute = hospitalConfig.satisfaction_await || 60;
        const rowsToSend = filteredRows.map((item) => {
            return {
                ...item,
                await_minute,
                date_alert_request: (0, dayjs_1.default)(item.date_service).add(await_minute, 'minutes').format('YYYY-MM-DD HH:mm:ss'),
                date_service: (0, dayjs_1.default)(item.date_service).format('YYYY-MM-DD'),
                hospcode
            };
        });
        let result = await (0, moph_refer_1.sendingToMoph)('/save-moph-alert', rowsToSend);
        console.log((0, dayjs_1.default)().format('HH:mm:ss'), `send moph alert ${rowsToSend.length} rows, result status:`, result.statusCode || '', result.message || '');
        result.resultList = result?.resultList.map((item) => { delete item?.result; return item; });
        if (result.statusCode === 200) {
            const sentVns = filteredRows.map((row) => row.vn);
            await (0, cache_db_1.insertSentVns)(sentVns, hospcode);
            await (0, cache_db_1.cleanupOldRecords)(2);
        }
        return result;
    }
    else {
        console.log((0, dayjs_1.default)().format('HH:mm:ss'), 'send moph alert', 'No opd visit data');
        await (0, cache_db_1.cleanupOldRecords)(2);
        return { statusCode: 200, message: 'No opd visit data' };
    }
}
