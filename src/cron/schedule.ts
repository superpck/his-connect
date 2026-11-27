import { getTimestamp } from './helpers';

export interface ServiceSchedule {
  version: string;
  apiSubVersion: string;
  autosend: boolean;
  minute: number;
  service?: string;
}

export interface TimingSchedules {
  [key: string]: ServiceSchedule;
}

/**
 * Read a service schedule from environment variables.
 * `minute` is clamped to `minMinutes`; the value is "every N minutes since midnight".
 */
function configureService(
  autoSendEnvVar: string,
  minuteEnvVar: string,
  minMinutes: number
): ServiceSchedule {
  const parsedMinute = parseInt(process.env[minuteEnvVar] || '0');
  const minute = Math.max(Number.isNaN(parsedMinute) ? 0 : parsedMinute, minMinutes);

  return {
    version: global.appDetail.version,
    apiSubVersion: global.appDetail.subVersion,
    autosend: +process.env[autoSendEnvVar] === 1,
    minute
  };
}

export function configureTimingSchedules(): TimingSchedules {
  return {
    isonline: configureService('IS_AUTO_SEND', 'IS_AUTO_SEND_EVERY_MINUTE', 10),
    nrefer: configureService('NREFER_AUTO_SEND', 'NREFER_AUTO_SEND_EVERY_MINUTE', 5)
  };
}

export function logScheduledServices(timingSchedule: TimingSchedules): void {
  Object.entries(timingSchedule).forEach(([service, config]) => {
    if (config.autosend) {
      console.log(`${getTimestamp()} crontab ${service} start every ${config.minute} (minute) from midnight.`);
    }
  });
}
