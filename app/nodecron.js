"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = cronjob;
const dayjs_1 = __importDefault(require("./utils/dayjs"));
const moph_erp_1 = require("./task/moph-erp");
const moph_iot_1 = __importDefault(require("./task/moph-iot"));
const moph_alert_1 = require("./task/moph-alert");
const moph_starter_1 = __importDefault(require("./task/moph-starter"));
const moph_appointment_1 = __importDefault(require("./task/moph-appointment"));
const helpers_1 = require("./cron/helpers");
const leader_1 = require("./cron/leader");
const jobRunner_1 = require("./cron/jobRunner");
const schedule_1 = require("./cron/schedule");
const service_time_1 = require("./task/service-time");
const cron = require('node-cron');
const referCrontab = require('./routes/refer/crontab');
const UATMode = process.env.UAT_MODE || null;
const cronjobStartupTimeoutMs = Math.max(1000, +(process.env.CRONJOB_STARTUP_TIMEOUT_MS || 12000));
const LEADER_RECHECK_EVERY_TICKS = 5;
function runScheduledJobs(timingSchedule, random) {
    const now = (0, dayjs_1.default)();
    const minuteNow = now.minute();
    const hourNow = now.hour();
    const minuteSinceMidnight = hourNow * 60 + minuteNow;
    const onRandomInterval = minuteSinceMidnight > 0 && minuteSinceMidnight % random.minute === 0;
    if (minuteSinceMidnight > 0 && minuteSinceMidnight % 2 === 1) {
        (0, jobRunner_1.logJobStatus)();
    }
    if (minuteNow !== 0 && minuteNow % random.minute === 0) {
        (0, jobRunner_1.runJob)('updateAlive', moph_erp_1.updateAlive, true);
        (0, jobRunner_1.runJob)('mophAlertSurvey', moph_alert_1.mophAlertSurvey, true);
    }
    if (minuteSinceMidnight > 0 && minuteSinceMidnight % 2 === 0) {
        (0, jobRunner_1.runJob)('erpAdminRequest', moph_erp_1.erpAdminRequest, true);
    }
    if (minuteNow === random.minute) {
        (0, jobRunner_1.runJob)('sendBedOccupancy', moph_erp_1.sendBedOccupancy, true);
    }
    if (onRandomInterval) {
        (0, jobRunner_1.runJob)('mophAppointment', () => moph_appointment_1.default.process(), true);
        (0, jobRunner_1.runJob)('mophIot', () => moph_iot_1.default.processIoT(), true);
    }
    if (hourNow === random.hour && minuteNow === random.minute) {
        console.log(`   --> 📅 Daily Task: Executing Ward Name & Bed No...`);
        (0, jobRunner_1.runJob)('sendWardName', moph_erp_1.sendWardName, true);
        (0, jobRunner_1.runJob)('sendBedNo', moph_erp_1.sendBedNo, true);
    }
    if ([3, 11, random.hour].includes(hourNow) && minuteNow === random.minute) {
        console.log(`   --> 📅 Daily Task: Executing opdTimeService...`);
        (0, jobRunner_1.runJob)('opdTimeService', service_time_1.opdTimeService, true);
    }
    const nrefer = timingSchedule['nrefer'];
    if (nrefer.autosend && minuteSinceMidnight % nrefer.minute === 0) {
        if (hourNow % 2 === 0 && minuteNow === 56) {
            (0, jobRunner_1.runJob)('sendNReferIPD', () => referCrontab.processSend(global.dbHIS, { ...nrefer, service: 'ipdChecking' }));
        }
        (0, jobRunner_1.runJob)('sendNRefer', () => referCrontab.processSend(global.dbHIS, nrefer));
    }
    const isonline = timingSchedule['isonline'];
    if (isonline.autosend && minuteSinceMidnight % isonline.minute === 0) {
        (0, jobRunner_1.runJob)('sendISOnline', () => {
            console.log(`${(0, dayjs_1.default)().locale('th').format('HH:mm:ss')} start cronjob 'isonline' on PID ${process.pid}`);
            return require('./routes/isonline/crontab')(undefined, undefined, global.dbISOnline, isonline);
        });
    }
    if (minuteNow === 0) {
        (0, jobRunner_1.runJob)('getmophUrl', async () => {
            global.mophService = await require('./routes/main/crontab')(global.mophService, {});
        });
    }
}
async function cronjob(fastify) {
    if (UATMode && UATMode == 'YES') {
        return;
    }
    const startupAt = Date.now();
    console.info(`${(0, helpers_1.getTimestamp)()} Cronjob plugin init start for hospcode ${process.env.HOSPCODE || 'unknown'}`);
    try {
        await (0, helpers_1.withTimeout)(moph_starter_1.default.getMophConfig({
            purpose: 'cronjob-startup',
            timeoutMs: cronjobStartupTimeoutMs
        }), cronjobStartupTimeoutMs, 'cronjob startup config fetch');
        console.info(`${(0, helpers_1.getTimestamp)()} Cronjob startup config ready in ${Date.now() - startupAt}ms`);
    }
    catch (error) {
        console.error(`${(0, helpers_1.getTimestamp)()} Cronjob startup config unavailable after ${Date.now() - startupAt}ms: ${(0, helpers_1.getErrorMessage)(error)}. Continuing startup without blocking cron registration.`);
    }
    (0, leader_1.updateProcessState)();
    (0, leader_1.logProcessState)();
    const secondNow = (0, dayjs_1.default)().second();
    const timingSch = `${secondNow} * * * * *`;
    const random = {
        minute: 10 + (Math.ceil(Math.random() * 10) || 1),
        hour: Math.ceil(Math.random() * 22) || 1
    };
    const timingSchedule = (0, schedule_1.configureTimingSchedules)();
    if (leader_1.processState.isFirstProcess) {
        console.log(`${(0, helpers_1.getTimestamp)()} Start API for Hospcode ${process.env.HOSPCODE}`);
        console.log(`   ⏰ Random time config:`);
        console.log(`      - Alive/Alert: Every ${random.minute} minutes`);
        console.log(`      - Bed Occupancy: At minute ${random.minute}`);
        console.log(`      - Ward/Bed Update: At ${random.hour}:${random.minute}:${secondNow}`);
        (0, schedule_1.logScheduledServices)(timingSchedule);
    }
    let startupTimeout;
    if (leader_1.processState.isFirstProcess) {
        startupTimeout = setTimeout(() => {
            (0, jobRunner_1.runJob)('updateAlive', moph_erp_1.updateAlive, true);
            (0, jobRunner_1.runJob)('sendWardName', moph_erp_1.sendWardName, true);
            (0, jobRunner_1.runJob)('sendBedNo', moph_erp_1.sendBedNo, true);
            (0, service_time_1.opdTimeService)();
        }, 5000);
    }
    let tickCount = 0;
    const scheduledTask = cron.schedule(timingSch, () => {
        if (++tickCount % LEADER_RECHECK_EVERY_TICKS === 0 && (0, leader_1.updateProcessState)()) {
            console.log(`${(0, helpers_1.getTimestamp)()} Leadership changed: isFirstProcess=${leader_1.processState.isFirstProcess}`);
            (0, leader_1.logProcessState)();
        }
        if (leader_1.processState.isFirstProcess) {
            runScheduledJobs(timingSchedule, random);
        }
    });
    fastify.addHook('onClose', (instance, done) => {
        if (startupTimeout)
            clearTimeout(startupTimeout);
        scheduledTask?.stop();
        done();
    });
    console.info(`${(0, helpers_1.getTimestamp)()} Cronjob plugin registered in ${Date.now() - startupAt}ms`);
}
