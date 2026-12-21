import { execSync } from 'child_process';
import { getTimestamp } from './helpers';

interface PM2Process {
  pid: number;
  name: string;
  pm2_env: {
    status: string;
  };
}

interface ProcessState {
  firstProcessPid: number;
  pm2Name: string;
  pm2List: number[];
  isFirstProcess: boolean;
}

const instanceId = process.env.NODE_APP_INSTANCE ? +process.env.NODE_APP_INSTANCE + 1 : null;

export const processState: ProcessState = {
  firstProcessPid: 0,
  pm2Name: 'unknown',
  pm2List: [],
  isFirstProcess: false
};

// True once PM2 has been queried successfully; later transient failures keep the last known role
let hasVerifiedState = false;

const pm2Cache = {
  processes: [] as PM2Process[],
  lastUpdate: 0,
  ttl: 30000
};

/**
 * Get PM2 processes with caching to reduce shell executions.
 * Returns `null` (not `[]`) when discovery fails, so callers can distinguish
 * "PM2 has no processes" from "we couldn't ask PM2" and fail closed accordingly.
 */
function getPM2ProcessesOld(): PM2Process[] | null {
  const now = Date.now();
  if (now - pm2Cache.lastUpdate < pm2Cache.ttl && pm2Cache.processes.length > 0) {
    return pm2Cache.processes;
  }

  try {
    const output = execSync('pm2 jlist', { encoding: 'utf8' });
    pm2Cache.processes = JSON.parse(output);
    pm2Cache.lastUpdate = now;
    return pm2Cache.processes;
  } catch (error) {
    console.error(`${getTimestamp()} ❌ Failed to get PM2 list:`, error.message);
    return null;
  }
}
function getPM2Processes(): PM2Process[] | null {
  const now = Date.now();
  if (now - pm2Cache.lastUpdate < pm2Cache.ttl && pm2Cache.processes.length > 0) {
    return pm2Cache.processes;
  }

  try {
    const output = execSync('pm2 jlist', {
      encoding: 'utf8',
      env: { ...process.env, NODE_NO_WARNINGS: '1' },
      stdio: ['ignore', 'pipe', 'ignore']
    });

    // ข้ามข้อความขึ้นต้นอย่าง [PM2] ไปหาจุดเริ่มของ JSON Array จริงๆ
    const trimmed = output.trim();
    if (trimmed.endsWith('[]')) {
      pm2Cache.processes = [];
    } else {
      const start = trimmed.indexOf('[{');
      const end = trimmed.lastIndexOf(']');
      if (start === -1 || end === -1 || end < start) {
        throw new Error(`Invalid JSON output: ${trimmed.slice(0, 120)}`);
      }
      pm2Cache.processes = JSON.parse(trimmed.slice(start, end + 1));
    }

    pm2Cache.lastUpdate = now;
    return pm2Cache.processes;
  } catch (error: any) {
    console.error(`${getTimestamp()} ❌ Failed to get PM2 list:`, error.message);
    return null;
  }
}


/**
 * Update the process state information.
 *
 * When this process isn't managed by PM2 at all (e.g. local dev via nodemon/ts-node,
 * detected via the absence of `process.env.pm_id`), it's safe to act as the sole/first
 * instance. But when PM2 discovery fails while running *under* PM2 (cluster mode), we
 * fail closed (isFirstProcess = false) instead of defaulting to our own PID — otherwise
 * every worker in the cluster would independently believe it is the "first process" and
 * run scheduled jobs redundantly (duplicate sends to MOPH/refer, duplicate DB writes).
 *
 * Returns true when leadership changed, so callers can log it.
 */
export function updateProcessState(): boolean {
  const myPid = process.pid;
  const wasFirstProcess = processState.isFirstProcess;
  const processes = getPM2Processes();
  const isRunningUnderPM2 = !!process.env.pm_id;

  if (processes === null && hasVerifiedState) {
    return false;
  }

  if (processes === null) {
    processState.pm2Name = process.env.PM2_NAME || 'unknown';
    if (isRunningUnderPM2) {
      processState.pm2List = [];
      processState.firstProcessPid = -1;
      processState.isFirstProcess = false;
      console.error(`${getTimestamp()} ⚠️  Could not verify PM2 leadership; skipping leader role on this instance to avoid duplicate cron execution.`);
    } else {
      processState.pm2List = [myPid];
      processState.firstProcessPid = myPid;
      processState.isFirstProcess = true;
    }
  } else {
    hasVerifiedState = true;
    processState.pm2Name = processes.find(p => p.pid === myPid)?.name || process.env.PM2_NAME || 'unknown';

    const sameNameProcesses = processes.filter(p =>
      p.name === processState.pm2Name && p.pm2_env.status === 'online'
    );

    processState.pm2List = sameNameProcesses.map(p => p.pid);
    processState.firstProcessPid = sameNameProcesses[0]?.pid || myPid;
    processState.isFirstProcess = processState.firstProcessPid === myPid;
  }

  return wasFirstProcess !== processState.isFirstProcess;
}

export function logProcessState(): void {
  console.log(`   ⬜ Instance: ${instanceId}.${processState.pm2Name} (PID: ${process.pid}), First PID: ${processState.firstProcessPid}`);
}
