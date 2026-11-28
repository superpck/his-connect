"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const moment_1 = __importDefault(require("moment"));
const hismodel_1 = __importDefault(require("./../routes/his/hismodel"));
const utils_1 = require("../utils/utils");
const authenticate_1 = require("../middleware/authenticate");
const moph_refer_1 = require("../middleware/moph-refer");
const dbConnection = require('../plugins/db');
let db = dbConnection('HIS');
let hisHospcode = process.env.HOSPCODE;
let token;
const groupByCode = {
    '10': '1',
    '08': '2',
    '8': '2',
    '02': '3',
    '2': '3',
    '03': '3',
    '3': '3',
    '04': '3',
    '4': '3',
    '05': '3',
    '5': '3',
    '06': '3',
    '6': '3',
    '07': '3',
    '7': '3',
    '11': '3',
    '12': '3',
    '13': '3',
    '14': '3',
    '15': '3',
};
const getGrp = (code) => {
    if (!code)
        return null;
    return groupByCode[code] ?? '4';
};
const addedColumn = ['seq', 'sdx', 'proc', 'udp'];
let hospitalConfig;
const processCMI = (async (dateStart = null, dateEnd = null) => {
    hospitalConfig = await (0, moph_refer_1.getHospitalConfig)();
    if (!hospitalConfig || !hospitalConfig?.configure?.moph_cmi) {
        console.info((0, moment_1.default)().format('HH:mm:ss'), '❌ CMI Config not found.');
    }
    const cmiConfig = hospitalConfig?.configure?.moph_cmi?.enable ?? false;
    if (!cmiConfig) {
        console.info((0, moment_1.default)().format('HH:mm:ss'), '⚠️ CMI sending not enabled.');
    }
    dateStart = dateStart ? (0, moment_1.default)(dateStart).format('YYYY-MM-DD') : (0, moment_1.default)().subtract(25, 'days').format('YYYY-MM-DD');
    dateEnd = dateEnd ? (0, moment_1.default)(dateEnd).format('YYYY-MM-DD') : (0, moment_1.default)().subtract(20, 'days').format('YYYY-MM-DD');
    console.log((0, moment_1.default)().format('HH:mm:ss'), `Processing CMI for date range: ${dateStart} to ${dateEnd}`);
    return await getIPD(dateStart, dateEnd);
});
const getIPD = (async (dateStart, dateEnd) => {
    try {
        dateStart = (0, moment_1.default)(dateStart).format('YYYY-MM-DD');
        dateEnd = (0, moment_1.default)(dateEnd).format('YYYY-MM-DD');
        let rows = [];
        let date = dateStart;
        do {
            const result = await getIPDDischarge(date);
            if (result && result.length > 0) {
                rows = [...rows, ...result];
            }
            date = (0, moment_1.default)(date).add(1, 'days').format('YYYY-MM-DD');
        } while (date <= dateEnd);
        const onlyAdjRw = hospitalConfig?.configure?.moph_cmi?.rw_more_0 || false;
        if (onlyAdjRw) {
            rows = rows.filter(row => Number(row.adjrw || 0) > 0);
        }
        if (rows.length > 0) {
            console.log(rows.slice(0, 2));
            console.log((0, moment_1.default)().format('HH:mm:ss'), `DRG/CMI: Discharge founded ${rows.length} IPD discharges on ${dateStart} to ${dateEnd}`);
            let drgRows = [];
            for (let row of rows) {
                const insure = row?.instype || row?.insure || row?.pttype || null;
                const insuregrp = insure ? insure.substring(0, 2) : (row?.insuregrp || row?.pttype || null);
                const grp = '';
                let data = {
                    hcode: hisHospcode,
                    an: row.an,
                    hn: row.hn || row.pid,
                    pid: row.hn || row.pid,
                    seq: row?.vn || row.seq || null,
                    sex: row?.sex, dob: row.dob || null,
                    age: row?.age?.year || 0, ageday: row?.age?.year == 0 ? row?.age?.days : 0,
                    dateadm: (0, moment_1.default)(row?.datetime_admit).format('YYYY-MM-DD HH:mm:ss'),
                    datedsc: (0, moment_1.default)(row?.datetime_discharge).format('YYYY-MM-DD HH:mm:ss'),
                    warddsc: row?.warddsc || row?.warddisch || row?.wardadmit || null,
                    dischs: row?.dischstatus || row?.dischs || null,
                    discht: row?.dischtype || row?.discht || null,
                    los: Number(row?.los || 0), actlos: Number(row?.actlos || 0),
                    pdx: '',
                    drpdx: null,
                    sdx: [],
                    proc: [],
                    referin: row?.referinhosp,
                    admwt: Number(row?.admwt || row?.admitweight || 0),
                    insure,
                    inscl: row?.insclass || row?.inscl || null,
                    insuregrp, grp,
                    pttype: row?.pttype || row?.insuregrp || null,
                    total: Number(row?.price || 0),
                    mdc: row.mdc || row.drg.substring(0, 2),
                    drg: row.drg,
                    rw: Number(row.rw || 0),
                    adjrw: Number(row.adjrw || 0),
                    wtlos: Number(row.wtlos || 0),
                    ot: row.ot || null,
                    err: row?.error || 0,
                    warn: row?.warning || 0,
                    tgrp: row.grouper_version,
                    udp: row?.lastupdate || row?.d_update || row?.udp || null
                };
                let i = 0;
                for (const d of row.dx) {
                    const dx = (d.diagcode || '').replace('.', '').toUpperCase();
                    if (d.diagtype === '1') {
                        data.pdx = dx;
                        data.drpdx = d.provider || null;
                    }
                    else {
                        if (i++ < 12) {
                            data.sdx.push({ diagcode: dx, diagtype: d.diagtype, dr: d.provider || null });
                        }
                    }
                }
                i = 0;
                for (const op of row.op) {
                    const proc = op.procedcode.replace(/\/|\-|\*/g, '+').replace('.', '');
                    if (proc && i++ < 20) {
                        data.proc.push({
                            procedurecode: proc,
                            datein: op.timestart ? (0, moment_1.default)(op.timestart).format('YYYY-MM-DD HH:mm:ss') : null,
                            dateout: op.timefinish ? (0, moment_1.default)(op.timefinish).format('YYYY-MM-DD HH:mm:ss') : null,
                            dr: op.provider || op.doctor || null
                        });
                    }
                }
                drgRows.push(data);
            }
            return await sendingToMoph(drgRows);
        }
        else {
            console.error((0, moment_1.default)().format('HH:mm:ss'), `DRG/CMI: No data found for IPD discharge on ${date}`);
            return false;
        }
    }
    catch (error) {
        console.error((0, moment_1.default)().format('HH:mm:ss'), 'DRG/CMI: Error in getIPD:', error.message || error);
        return error;
    }
});
async function getIPDDischarge(date) {
    try {
        date = (0, moment_1.default)(date).format('YYYY-MM-DD');
        let rows = await hismodel_1.default.getAdmission(db, 'datedisc', date, '', false);
        if (!rows || rows.length === 0) {
            return [];
        }
        rows = await (0, utils_1.toLowerColumnName)(rows);
        for (let row of rows) {
            row.dob = row?.dob ? (0, moment_1.default)(row.dob).format('YYYY-MM-DD') : null;
            if (row.dob && row?.datetime_admit) {
                row.age = await (0, utils_1.dateLen)(row.dob, row.datetime_admit);
            }
            else {
                row.age = { year: 0, days: 0 };
            }
            row.dx = [];
            row.op = [];
            row.charge = [];
        }
        rows = rows.filter((r) => r?.drg && r?.grouper_version);
        if (!rows || rows.length === 0) {
            return [];
        }
        let anList = rows.map((r) => r.an);
        let dx = await hismodel_1.default.getDiagnosisIpd(db, 'an', anList);
        dx = await (0, utils_1.toLowerColumnName)(dx);
        dx.filter((r) => ['1', '2', '3', '5'].includes(r.diagtype))
            .forEach((d) => {
            const index = rows.findIndex((r) => r.an === d.an);
            rows[index].dx.push(d);
        });
        let op = await hismodel_1.default.getProcedureIpd(db, anList);
        op = await (0, utils_1.toLowerColumnName)(op);
        op.forEach((p) => {
            const index = rows.findIndex((r) => r.an === p.an);
            rows[index].op.push(p);
        });
        return rows;
    }
    catch (error) {
        console.error((0, moment_1.default)().format('HH:mm:ss'), error.message || error);
        throw error;
    }
}
async function sendingToMoph(rows) {
    if (!rows || rows.length === 0) {
        console.log((0, moment_1.default)().format('HH:mm:ss'), 'DRG/CMI: No rows to send to MOPH.');
        return [];
    }
    console.log(rows.length, rows.slice(0, 2));
    try {
        token = await (0, authenticate_1.getNReferToken)();
        if (!token) {
            console.error((0, moment_1.default)().format('HH:mm:ss'), 'DRG/CMI: Cannot get MOPH API token.');
            return null;
        }
        let results = [];
        for (let row of rows) {
        }
        return results;
    }
    catch (error) {
        console.error((0, moment_1.default)().format('HH:mm:ss'), 'DRG/CMI: Error in sendingToMoph:', error.message || error);
        throw error;
    }
}
async function sendRow(row) {
    try {
        console.log(row);
        return true;
    }
    catch (error) {
        console.error((0, moment_1.default)().format('HH:mm:ss'), 'DRG/CMI: Error in sendRow:', error.message || error);
        throw error;
    }
}
exports.default = { processCMI };
