"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.configureTimingSchedules = configureTimingSchedules;
exports.logScheduledServices = logScheduledServices;
const helpers_1 = require("./helpers");
function configureService(autoSendEnvVar, minuteEnvVar, minMinutes) {
    const parsedMinute = parseInt(process.env[minuteEnvVar] || '0');
    const minute = Math.max(Number.isNaN(parsedMinute) ? 0 : parsedMinute, minMinutes);
    return {
        version: global.appDetail.version,
        apiSubVersion: global.appDetail.subVersion,
        autosend: +process.env[autoSendEnvVar] === 1,
        minute
    };
}
function configureTimingSchedules() {
    return {
        isonline: configureService('IS_AUTO_SEND', 'IS_AUTO_SEND_EVERY_MINUTE', 10),
        nrefer: configureService('NREFER_AUTO_SEND', 'NREFER_AUTO_SEND_EVERY_MINUTE', 5)
    };
}
function logScheduledServices(timingSchedule) {
    Object.entries(timingSchedule).forEach(([service, config]) => {
        if (config.autosend) {
            console.log(`${(0, helpers_1.getTimestamp)()} crontab ${service} start every ${config.minute} (minute) from midnight.`);
        }
    });
}
