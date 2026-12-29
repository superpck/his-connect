import { FastifyInstance } from "fastify";
import dayjs from './utils/dayjs';
import { sendWardName, sendBedNo, sendBedOccupancy, updateAlive, erpAdminRequest } from "./task/moph-erp";
import mophIot from "./task/moph-iot";
import mophCMI from "./task/moph-cmi";
import { mophAlertSurvey } from "./task/moph-alert";
import mophStartTask from "./task/moph-starter";
import mophAppointment from "./task/moph-appointment";
import { getErrorMessage, getTimestamp, withTimeout } from "./cron/helpers";
import { logProcessState, processState, updateProcessState } from "./cron/leader";
import { logJobStatus, runJob } from "./cron/jobRunner";
import { configureTimingSchedules, logScheduledServices, TimingSchedules } from "./cron/schedule";
import { opdTimeService } from "./task/service-time_old";

const cron = require('node-cron');
const referCrontab = require('./routes/refer/crontab');
const UATMode = process.env.UAT_MODE || null;
const cronjobStartupTimeoutMs = Math.max(1000, +(process.env.CRONJOB_STARTUP_TIMEOUT_MS || 12000));
const LEADER_RECHECK_EVERY_TICKS = 5;

interface RandomTimes {
  minute: number;
  hour: number;
}

/**
 * All per-minute jobs, in one place. Every job goes through runJob so that an
 * overrunning job is skipped (not stacked) and failures are logged, not unhandled.
 */
function runScheduledJobs(timingSchedule: TimingSchedules, random: RandomTimes): void {
  const now = dayjs();
  const minuteNow = now.minute();
  const hourNow = now.hour();
  const minuteSinceMidnight = hourNow * 60 + minuteNow;
  const onRandomInterval = minuteSinceMidnight > 0 && minuteSinceMidnight % random.minute === 0;

  if (minuteSinceMidnight > 0 && minuteSinceMidnight % 2 === 1) {
    logJobStatus();
  }

  if (minuteNow !== 0 && minuteNow % random.minute === 0) {
    runJob('updateAlive', updateAlive, true);
    runJob('mophAlertSurvey', mophAlertSurvey, true);
  }

  if (minuteSinceMidnight > 0 && minuteSinceMidnight % 2 === 0) {
    runJob('erpAdminRequest', erpAdminRequest, true);
  }

  if (minuteNow === random.minute) {
    runJob('sendBedOccupancy', sendBedOccupancy, true);
  }

  if (onRandomInterval) {
    runJob('mophAppointment', () => mophAppointment.process(), true);
    runJob('mophIot', () => mophIot.processIoT(), true);
  }

  if (hourNow === random.hour && minuteNow === random.minute) {
    console.log(`   --> 📅 Daily Task: Executing Ward Name & Bed No...`);
    runJob('sendWardName', sendWardName, true);
    runJob('sendBedNo', sendBedNo, true);
  }

  if ([3, 11 ,random.hour].includes(hourNow) && minuteNow === random.minute) {
    console.log(`   --> 📅 Daily Task: Executing opdTimeService...`);
    runJob('opdTimeService', opdTimeService, true);
  }

  const nrefer = timingSchedule['nrefer'];
  if (nrefer.autosend && minuteSinceMidnight % nrefer.minute === 0) {
    // IPD checking every even hour at :56
    if (hourNow % 2 === 0 && minuteNow === 56) {
      runJob('sendNReferIPD', () =>
        referCrontab.processSend(global.dbHIS, { ...nrefer, service: 'ipdChecking' }));
    }

    runJob('sendNRefer', () => referCrontab.processSend(global.dbHIS, nrefer));
  }

  const isonline = timingSchedule['isonline'];
  if (isonline.autosend && minuteSinceMidnight % isonline.minute === 0) {
    runJob('sendISOnline', () => {
      console.log(`${dayjs().locale('th').format('HH:mm:ss')} start cronjob 'isonline' on PID ${process.pid}`);
      return require('./routes/isonline/crontab')(undefined, undefined, global.dbISOnline, isonline);
    });
  }

  // Refresh MOPH URL at the top of each hour
  if (minuteNow === 0) {
    runJob('getmophUrl', async () => {
      global.mophService = await require('./routes/main/crontab')(global.mophService, {});
    });
  }
}

export default async function cronjob(fastify: FastifyInstance): Promise<void> {
  if (UATMode && UATMode == 'YES') {
    return;
  }

  const startupAt = Date.now();
  console.info(`${getTimestamp()} Cronjob plugin init start for hospcode ${process.env.HOSPCODE || 'unknown'}`);

  try {
    await withTimeout(
      mophStartTask.getMophConfig({
        purpose: 'cronjob-startup',
        timeoutMs: cronjobStartupTimeoutMs
      }),
      cronjobStartupTimeoutMs,
      'cronjob startup config fetch'
    );
    console.info(`${getTimestamp()} Cronjob startup config ready in ${Date.now() - startupAt}ms`);
  } catch (error) {
    console.error(`${getTimestamp()} Cronjob startup config unavailable after ${Date.now() - startupAt}ms: ${getErrorMessage(error)}. Continuing startup without blocking cron registration.`);
  }

  updateProcessState();
  logProcessState();

  // รันที่วินาทีที่ start process ของทุกนาที
  const secondNow = dayjs().second();
  const timingSch = `${secondNow} * * * * *`;

  const random: RandomTimes = {
    minute: 10 + (Math.ceil(Math.random() * 10) || 1),
    hour: Math.ceil(Math.random() * 22) || 1
  };

  const timingSchedule = configureTimingSchedules();

  if (processState.isFirstProcess) {
    console.log(`${getTimestamp()} Start API for Hospcode ${process.env.HOSPCODE}`);
    console.log(`   ⏰ Random time config:`);
    console.log(`      - Alive/Alert: Every ${random.minute} minutes`);
    console.log(`      - Bed Occupancy: At minute ${random.minute}`);
    console.log(`      - Ward/Bed Update: At ${random.hour}:${random.minute}:${secondNow}`);
    logScheduledServices(timingSchedule);
  }

  let startupTimeout: NodeJS.Timeout | undefined;
  if (processState.isFirstProcess) {
    startupTimeout = setTimeout(() => {
      runJob('updateAlive', updateAlive, true);
      runJob('sendWardName', sendWardName, true);
      runJob('sendBedNo', sendBedNo, true);

      // *** for test only ******************
      // opdTimeService();
      // runJob('mophCMI', () => mophCMI.processCMI(), true);
      // mophIot.processIoT();
      // mophAppointment.process('2026-02-08');
      // *** end test ***********************
    }, 5000);
  }

  let tickCount = 0;
  const scheduledTask = cron.schedule(timingSch, () => {
    // Re-evaluate leadership periodically so a surviving instance takes over if the leader restarts
    if (++tickCount % LEADER_RECHECK_EVERY_TICKS === 0 && updateProcessState()) {
      console.log(`${getTimestamp()} Leadership changed: isFirstProcess=${processState.isFirstProcess}`);
      logProcessState();
    }

    if (processState.isFirstProcess) {
      runScheduledJobs(timingSchedule, random);
    }
  });

  // Stop the scheduled task and startup timer on shutdown or plugin re-registration
  fastify.addHook('onClose', (instance, done) => {
    if (startupTimeout) clearTimeout(startupTimeout);
    scheduledTask?.stop();
    done();
  });

  console.info(`${getTimestamp()} Cronjob plugin registered in ${Date.now() - startupAt}ms`);
}
