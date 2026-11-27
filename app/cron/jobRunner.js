"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runJob = runJob;
exports.logJobStatus = logJobStatus;
const moment_1 = __importDefault(require("moment"));
const helpers_1 = require("./helpers");
const jobQueue = {};
async function runJob(jobName, jobFn, quiet = false) {
    if (jobQueue[jobName]?.isRunning) {
        return;
    }
    jobQueue[jobName] = { isRunning: true, quiet };
    try {
        await jobFn();
        jobQueue[jobName] = { isRunning: false, lastRun: (0, moment_1.default)(), quiet };
    }
    catch (error) {
        console.error(`${(0, helpers_1.getTimestamp)()} Error in job ${jobName}:`, (0, helpers_1.getErrorMessage)(error));
        jobQueue[jobName] = { isRunning: false, quiet };
    }
}
function logJobStatus() {
    Object.entries(jobQueue).forEach(([jobName, state]) => {
        if (state.lastRun && !state.quiet) {
            console.log(`${(0, helpers_1.getTimestamp)()} Last process time '${jobName}' ${state.lastRun.format('HH:mm:ss')}`);
            console.log('-'.repeat(70));
        }
    });
}
