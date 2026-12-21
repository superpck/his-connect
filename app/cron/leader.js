"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.processState = void 0;
exports.updateProcessState = updateProcessState;
exports.logProcessState = logProcessState;
const child_process_1 = require("child_process");
const helpers_1 = require("./helpers");
const instanceId = process.env.NODE_APP_INSTANCE ? +process.env.NODE_APP_INSTANCE + 1 : null;
exports.processState = {
    firstProcessPid: 0,
    pm2Name: 'unknown',
    pm2List: [],
    isFirstProcess: false
};
let hasVerifiedState = false;
const pm2Cache = {
    processes: [],
    lastUpdate: 0,
    ttl: 30000
};
function getPM2ProcessesOld() {
    const now = Date.now();
    if (now - pm2Cache.lastUpdate < pm2Cache.ttl && pm2Cache.processes.length > 0) {
        return pm2Cache.processes;
    }
    try {
        const output = (0, child_process_1.execSync)('pm2 jlist', { encoding: 'utf8' });
        pm2Cache.processes = JSON.parse(output);
        pm2Cache.lastUpdate = now;
        return pm2Cache.processes;
    }
    catch (error) {
        console.error(`${(0, helpers_1.getTimestamp)()} ❌ Failed to get PM2 list:`, error.message);
        return null;
    }
}
function getPM2Processes() {
    const now = Date.now();
    if (now - pm2Cache.lastUpdate < pm2Cache.ttl && pm2Cache.processes.length > 0) {
        return pm2Cache.processes;
    }
    try {
        const output = (0, child_process_1.execSync)('pm2 jlist', {
            encoding: 'utf8',
            env: { ...process.env, NODE_NO_WARNINGS: '1' },
            stdio: ['ignore', 'pipe', 'ignore']
        });
        const trimmed = output.trim();
        if (trimmed.endsWith('[]')) {
            pm2Cache.processes = [];
        }
        else {
            const start = trimmed.indexOf('[{');
            const end = trimmed.lastIndexOf(']');
            if (start === -1 || end === -1 || end < start) {
                throw new Error(`Invalid JSON output: ${trimmed.slice(0, 120)}`);
            }
            pm2Cache.processes = JSON.parse(trimmed.slice(start, end + 1));
        }
        pm2Cache.lastUpdate = now;
        return pm2Cache.processes;
    }
    catch (error) {
        console.error(`${(0, helpers_1.getTimestamp)()} ❌ Failed to get PM2 list:`, error.message);
        return null;
    }
}
function updateProcessState() {
    const myPid = process.pid;
    const wasFirstProcess = exports.processState.isFirstProcess;
    const processes = getPM2Processes();
    const isRunningUnderPM2 = !!process.env.pm_id;
    if (processes === null && hasVerifiedState) {
        return false;
    }
    if (processes === null) {
        exports.processState.pm2Name = process.env.PM2_NAME || 'unknown';
        if (isRunningUnderPM2) {
            exports.processState.pm2List = [];
            exports.processState.firstProcessPid = -1;
            exports.processState.isFirstProcess = false;
            console.error(`${(0, helpers_1.getTimestamp)()} ⚠️  Could not verify PM2 leadership; skipping leader role on this instance to avoid duplicate cron execution.`);
        }
        else {
            exports.processState.pm2List = [myPid];
            exports.processState.firstProcessPid = myPid;
            exports.processState.isFirstProcess = true;
        }
    }
    else {
        hasVerifiedState = true;
        exports.processState.pm2Name = processes.find(p => p.pid === myPid)?.name || process.env.PM2_NAME || 'unknown';
        const sameNameProcesses = processes.filter(p => p.name === exports.processState.pm2Name && p.pm2_env.status === 'online');
        exports.processState.pm2List = sameNameProcesses.map(p => p.pid);
        exports.processState.firstProcessPid = sameNameProcesses[0]?.pid || myPid;
        exports.processState.isFirstProcess = exports.processState.firstProcessPid === myPid;
    }
    return wasFirstProcess !== exports.processState.isFirstProcess;
}
function logProcessState() {
    console.log(`   ⬜ Instance: ${instanceId}.${exports.processState.pm2Name} (PID: ${process.pid}), First PID: ${exports.processState.firstProcessPid}`);
}
