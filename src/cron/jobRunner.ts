import moment from 'moment';
import { getErrorMessage, getTimestamp } from './helpers';

interface JobState {
  isRunning: boolean;
  lastRun?: moment.Moment;
  quiet?: boolean;
}

const jobQueue: { [key: string]: JobState } = {};

/**
 * Run a job unless the previous run of the same name is still in progress.
 * Never rejects; errors are logged. `quiet` jobs are left out of logJobStatus().
 * Fire-and-forget: callers should not await it inside the cron tick.
 */
export async function runJob(jobName: string, jobFn: () => any, quiet = false): Promise<void> {
  if (jobQueue[jobName]?.isRunning) {
    return;
  }

  jobQueue[jobName] = { isRunning: true, quiet };
  try {
    await jobFn();
    jobQueue[jobName] = { isRunning: false, lastRun: moment(), quiet };
  } catch (error) {
    console.error(`${getTimestamp()} Error in job ${jobName}:`, getErrorMessage(error));
    jobQueue[jobName] = { isRunning: false, quiet };
  }
}

export function logJobStatus(): void {
  Object.entries(jobQueue).forEach(([jobName, state]) => {
    if (state.lastRun && !state.quiet) {
      console.log(`${getTimestamp()} Last process time '${jobName}' ${state.lastRun.format('HH:mm:ss')}`);
      console.log('-'.repeat(70));
    }
  });
}
