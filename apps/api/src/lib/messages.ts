import type { TrialRow } from '../services/rows.js';

export interface ReminderMessage {
  title: string;
  body: string;
  url: string;
  emailSubject: string;
  emailBody: string;
}

function humanDuration(ms: number): string {
  const abs = Math.abs(ms);
  const days = Math.floor(abs / 86_400_000);
  const hours = Math.floor((abs % 86_400_000) / 3_600_000);
  const minutes = Math.floor((abs % 3_600_000) / 60_000);
  if (days > 0) return `${days} day${days === 1 ? '' : 's'}`;
  if (hours > 0) return `${hours} hour${hours === 1 ? '' : 's'}`;
  return `${Math.max(1, minutes)} minute${minutes === 1 ? '' : 's'}`;
}

/** Push + email copy for a scheduled reminder. */
export function buildReminderMessage(trial: TrialRow, kind: 'standard' | 'post_charge', webAppUrl: string): ReminderMessage {
  const url = `/trial/${trial.id}`;
  const link = `${webAppUrl}${url}`;
  const remaining = new Date(trial.trial_end_at).getTime() - Date.now();

  if (kind === 'post_charge') {
    return {
      title: `Did I get charged for ${trial.service_name}?`,
      body: `Your ${trial.service_name} trial has ended. If you were charged, open TrialGuard and check.`,
      url,
      emailSubject: `Did I get charged for ${trial.service_name}?`,
      emailBody: `Your ${trial.service_name} trial ended. If you were charged, open TrialGuard to check: ${link}\n\nIf you cancelled in time, tap "Mark as cancelled" and we will stop asking.`,
    };
  }

  return {
    title: `${trial.service_name} trial ends soon`,
    body: `Your ${trial.service_name} trial ends in ${humanDuration(remaining)}. Cancel before the charge hits.`,
    url,
    emailSubject: `${trial.service_name} trial ends in ${humanDuration(remaining)}`,
    emailBody: `Your ${trial.service_name} trial ends in ${humanDuration(remaining)}.\n\nCancel it here: ${link}`,
  };
}
