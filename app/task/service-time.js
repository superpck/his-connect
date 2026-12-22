"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.opdTimeService = void 0;
const dayjs_1 = __importDefault(require("../utils/dayjs"));
const axios_1 = __importDefault(require("axios"));
const utils_1 = require("../utils/utils");
const authenticate_1 = require("../middleware/authenticate");
const moph_refer_1 = require("../middleware/moph-refer");
const hismodel_1 = __importDefault(require("./../routes/his/hismodel"));
const dbConnection = require('../plugins/db');
let db = dbConnection('HIS');
const isSendTimeService = process.env.SEND_SERVICE_TIME?.trim().toLowerCase() !== 'false';
let token;
const sendUrl = process.env.NREFER_API_URL || 'https://nrefer.moph.go.th/api/his';
const opdTimeService = async (date = null) => {
    if (!isSendTimeService) {
        console.log((0, dayjs_1.default)().format('HH:mm:ss'), 'opdTimeService is disabled by SEND_SERVICE_TIME=false');
        return { status: 200 };
    }
    date = date || (0, dayjs_1.default)().subtract(25, 'hours').format('YYYY-MM-DD');
    return opdVisit(date);
};
exports.opdTimeService = opdTimeService;
const opdVisit = async (date) => {
    try {
        const result = await hismodel_1.default.getService(db, 'date_serv', date);
        console.log((0, dayjs_1.default)().format('HH:mm:ss'), 'Get opd time service', date, result.length);
        if (result && result.length > 0) {
            let rows = await (0, utils_1.toLowerColumnName)(result);
            rows = rows.sort((a, b) => (a.time_serv > b.time_serv ? 1 : -1));
            const vnList = rows.map((item) => item.vn);
            let resultStage = [];
            let opdDiagnosis = [];
            const chunkSize = 200;
            for (let i = 0; i < vnList.length; i += chunkSize) {
                const chunk = vnList.slice(i, i + chunkSize);
                const { rowsStage, rowsDx } = await getOpdVisitTimestamp(chunk);
                resultStage.push(...rowsStage);
                opdDiagnosis.push(...rowsDx);
            }
            resultStage = await (0, utils_1.toLowerColumnName)(resultStage);
            opdDiagnosis = await (0, utils_1.toLowerColumnName)(opdDiagnosis);
            let data = [];
            for (let row of rows) {
                let opd_visit_timestamp = resultStage.filter((item) => item.vn === row.vn && item.stage_code != 'SERVICE');
                const time_finished = row?.er_leave_datetime || row?.disc_date_er || null;
                row.opd_clinic_type = time_finished ? 'E' : 'G';
                if (!row?.time_finished) {
                    let timeService = resultStage.filter((item) => item.vn === row.vn && item.stage_code === 'SERVICE')
                        .sort((a, b) => (a.time_check > b.time_check ? -1 : 1));
                    row.time_finished = timeService.length > 0 ? timeService[0].time_end : null;
                }
                if (!row?.time_finished) {
                    row.time_finished = time_finished;
                }
                const diagnosis_opd = opdDiagnosis.filter((item) => item.vn === row.vn);
                const date_serv = (0, dayjs_1.default)(row.date_serv).format('YYYY-MM-DD');
                let visit = {
                    visit_id: row.hospcode + '-' + (row.vn || row.seq),
                    hospcode: row.hospcode || process.env.HOSPCODE,
                    vn: row.vn || row.seq,
                    visit_date: date_serv,
                    time_regis: (0, dayjs_1.default)(date_serv + ' ' + row.time_serv).format('YYYY-MM-DD HH:mm:ss'),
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
                    opd_visit_timestamp, diagnosis_opd,
                    data_source: 'HIS Connect',
                };
                const rowBytes = Buffer.byteLength(JSON.stringify(visit), 'utf8');
                data.push({ ...visit, rowBytes });
            }
            const resultSent = await sendMoph(data);
            return { status: 200, resultSent };
        }
        return { status: 200 };
    }
    catch (error) {
        console.error('==> opdTimeService', `Error processing OPD visit for date: ${date}`, error);
        (0, moph_refer_1.sendingError)({
            route_name: 'opdTimeService/opdVisit', error_code: error.status || '500',
            error_message: error.message || ''
        });
        return { status: error?.status || 500, message: error?.message || 'Error processing OPD visit error' };
    }
    async function getOpdVisitTimestamp(vn) {
        let rowsStage = [];
        let rowsDx = [];
        try {
            rowsStage = await hismodel_1.default.opdVisitTime(db, vn);
            rowsDx = await hismodel_1.default.getDiagnosisOpd(db, vn);
        }
        catch (error) {
            console.error('getOpdVisitTimestamp (2)', error.message || error);
            (0, moph_refer_1.sendingError)({
                route_name: 'getOpdVisitTimestamp', error_code: error.status || '500',
                error_message: error.message || ''
            });
        }
        finally {
            return { rowsStage, rowsDx };
        }
    }
    async function sendMoph(rows) {
        if (!rows || rows.length === 0)
            return 0;
        try {
            token = await (0, authenticate_1.getNReferToken)();
            if (!token)
                throw new Error('Failed to get NRefer token');
            const url = `${sendUrl}/service-time/save-service-time`;
            const headers = {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
                'Content-Encoding': 'gzip'
            };
            let sentResult = [];
            const chunkSize = 200;
            for (let i = 0; i < rows.length; i += chunkSize) {
                const chunk = rows.slice(i, i + chunkSize);
                const chunkGzip = await (0, utils_1.gzip)({ data: chunk });
                const response = await axios_1.default.post(url, chunkGzip, { headers });
                sentResult.push(response.data);
                console.log('sent opdTimeService to moph', `start:${i + 1}: ${chunk.length} rows size:${(JSON.stringify(chunk).length / 1024).toFixed(2)}KiB compressed:${(chunkGzip.length / 1024).toFixed(2)}KiB response:`, response?.status, response?.data?.result?.rows?.slice(0, 2));
            }
            return sentResult;
        }
        catch (error) {
            (0, moph_refer_1.sendingError)({
                route_name: 'opdTimeService', error_code: error.status || '500',
                error_message: error.message || ''
            });
            console.error('==> sendMoph', error.status || '', error.message || error);
            return 0;
        }
    }
};
