import { getPgPool } from '../db/postgres';
import { parsePort, readTrimmed, splitValues } from '../types/scheduled-report';
import { logger as defaultLogger } from '../utils/logger';

import { createSmtpTransport, escapeHtml } from './report-email-service';

import type { ApprovalWorkflow } from '../types/approval';
import type {
  ApprovalNotificationConfig,
  ApprovalNotificationEvent,
  ApprovalNotificationType,
} from '../types/approval-notification';
import type { ReportEmailLogger, ReportEmailTransport } from './report-email-service';

/**
 * Approval notifications are best-effort courtesy e-mails sent after an
 * approval transition has committed. The notifier never throws, never touches
 * the database when it is unconfigured or in test mode, and never writes
 * e-mail addresses, subjects, notes or raw error objects to the logs.
 */

const LOG_PREFIX = '[approval-notify]';
const MAX_EMAIL_LENGTH = 254;
const SINGLE_ADDRESS_PATTERN = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

export interface ApprovalNotificationLookupResult {
  /** Raw `metadata.submitterEmail` from the latest submit event; unvalidated. */
  submitterEmail: unknown;
  filename: string | null;
}

export type ApprovalNotificationLookup = (
  workflow: ApprovalWorkflow
) => Promise<ApprovalNotificationLookupResult>;

export interface ApprovalNotifierDependencies {
  transport?: ReportEmailTransport;
  logger?: ReportEmailLogger;
  skipSending?: boolean;
  lookup?: ApprovalNotificationLookup;
}

export interface ApprovalNotifier {
  notify(event: ApprovalNotificationEvent): Promise<boolean>;
}

interface NotificationLogFields {
  workflowId: string | undefined;
  type: ApprovalNotificationType | undefined;
  recipientCount: number;
  code?: unknown;
  responseCode?: unknown;
}

/** Validates an unverified value as one plain e-mail address safe for `to:`. */
export function isSafeEmailAddress(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= MAX_EMAIL_LENGTH &&
    !value.includes('\r') &&
    !value.includes('\n') &&
    SINGLE_ADDRESS_PATTERN.test(value)
  );
}

export function parseApprovalNotificationConfig(
  env: NodeJS.ProcessEnv = process.env
): ApprovalNotificationConfig | undefined {
  const host = readTrimmed(env, 'SMTP_HOST');
  const from = readTrimmed(env, 'APPROVAL_EMAIL_FROM', 'REPORT_EMAIL_FROM', 'EMAIL_FROM');
  if (!host || !from) return undefined;

  const portErrors: string[] = [];
  const port = parsePort(readTrimmed(env, 'SMTP_PORT'), portErrors);
  if (portErrors.length > 0) return undefined;

  const secureValue = readTrimmed(env, 'SMTP_SECURE');
  const secure = secureValue ? secureValue.toLowerCase() === 'true' : port === 465;
  const appPublicUrl = readTrimmed(env, 'APP_PUBLIC_URL')?.replace(/\/+$/, '');

  return {
    host,
    port,
    secure,
    user: readTrimmed(env, 'SMTP_USER'),
    pass: readTrimmed(env, 'SMTP_PASS'),
    from,
    reviewerRecipients: splitValues(readTrimmed(env, 'APPROVAL_NOTIFY_TO')).filter(
      isSafeEmailAddress
    ),
    appPublicUrl: appPublicUrl || undefined,
  };
}

async function defaultLookup(
  workflow: ApprovalWorkflow
): Promise<ApprovalNotificationLookupResult> {
  const pool = getPgPool();
  const [emailResult, uploadResult] = await Promise.all([
    pool.query<{ email: string | null }>(
      `SELECT metadata->>'submitterEmail' AS email
         FROM approval_workflow_events
        WHERE workflow_id = $1 AND event_type = 'submit'
        ORDER BY created_at DESC
        LIMIT 1`,
      [workflow.id]
    ),
    pool.query<{ filename: string | null }>('SELECT filename FROM uploads WHERE id = $1', [
      workflow.uploadId,
    ]),
  ]);

  return {
    submitterEmail: emailResult.rows[0]?.email ?? null,
    filename: uploadResult.rows[0]?.filename ?? null,
  };
}

function errorField(error: unknown, key: 'code' | 'responseCode'): unknown {
  if (error && typeof error === 'object' && key in error) {
    const value = (error as Record<string, unknown>)[key];
    return typeof value === 'string' || typeof value === 'number' ? value : undefined;
  }
  return undefined;
}

function logFields(
  event: ApprovalNotificationEvent | undefined,
  recipientCount: number,
  error?: unknown
): NotificationLogFields {
  return {
    workflowId: event?.workflow?.id,
    type: event?.type,
    recipientCount,
    code: errorField(error, 'code'),
    responseCode: errorField(error, 'responseCode'),
  };
}

/** Strips header-breaking characters from values interpolated into a subject. */
function singleLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

interface ComposedMessage {
  subject: string;
  text: string;
  html: string;
}

function composeMessage(
  event: ApprovalNotificationEvent,
  filename: string,
  appPublicUrl: string | undefined
): ComposedMessage {
  const period = event.workflow.period ? singleLine(event.workflow.period) : '-';
  const link = appPublicUrl ? `${appPublicUrl}/admin/approvals` : undefined;
  const safeName = escapeHtml(filename);

  let subject: string;
  const textLines: string[] = [];
  const htmlParts: string[] = [];

  switch (event.type) {
    case 'submitted':
      subject = `[Petakeu] Unggahan ${filename} menunggu tinjauan (${period})`;
      textLines.push(`Unggahan ${filename} untuk periode ${period} telah diajukan dan menunggu tinjauan.`);
      htmlParts.push(
        `<p>Unggahan <strong>${safeName}</strong> untuk periode <strong>${escapeHtml(period)}</strong> telah diajukan dan menunggu tinjauan.</p>`
      );
      break;
    case 'reviewed': {
      const notes = (event.notes ?? '').trim();
      subject = `[Petakeu] Catatan review untuk unggahan ${filename}`;
      textLines.push(
        `Peninjau menambahkan catatan untuk unggahan ${filename}:`,
        '',
        ...notes.split(/\r?\n/).map((line) => `> ${line}`),
        '',
        'Catatan ini bersifat informatif; proses persetujuan tetap berlanjut.'
      );
      htmlParts.push(
        `<p>Peninjau menambahkan catatan untuk unggahan <strong>${safeName}</strong>:</p>`,
        `<blockquote>${escapeHtml(notes).replace(/\r?\n/g, '<br>')}</blockquote>`,
        '<p>Catatan ini bersifat informatif; proses persetujuan tetap berlanjut.</p>'
      );
      break;
    }
    case 'approved':
      subject = `[Petakeu] Unggahan ${filename} telah disetujui`;
      textLines.push(`Unggahan ${filename} untuk periode ${period} telah disetujui.`);
      htmlParts.push(
        `<p>Unggahan <strong>${safeName}</strong> untuk periode <strong>${escapeHtml(period)}</strong> telah disetujui.</p>`
      );
      break;
    default:
      subject = `[Petakeu] Unggahan ${filename} telah dipublikasikan`;
      textLines.push(`Unggahan ${filename} untuk periode ${period} telah dipublikasikan.`);
      htmlParts.push(
        `<p>Unggahan <strong>${safeName}</strong> untuk periode <strong>${escapeHtml(period)}</strong> telah dipublikasikan.</p>`
      );
      break;
  }

  if (link) {
    textLines.push('', `Buka halaman persetujuan: ${link}`);
    htmlParts.push(`<p><a href="${escapeHtml(link)}">Buka halaman persetujuan</a></p>`);
  }

  return { subject, text: textLines.join('\n'), html: htmlParts.join('') };
}

export function createApprovalNotifier(
  config: ApprovalNotificationConfig | undefined,
  dependencies: ApprovalNotifierDependencies = {}
): ApprovalNotifier {
  const notifyLogger = dependencies.logger ?? (defaultLogger as unknown as ReportEmailLogger);
  const skipSending = dependencies.skipSending ?? process.env.NODE_ENV === 'test';
  const lookup = dependencies.lookup ?? defaultLookup;
  let transport = dependencies.transport;
  let missingReviewersLogged = false;

  async function notify(event: ApprovalNotificationEvent): Promise<boolean> {
    let recipientCount = 0;
    try {
      // Config and test-mode checks come before any DB query.
      if (!config || skipSending) return false;
      if (event.type === 'rejected') return false;

      if (event.type === 'submitted') {
        if (config.reviewerRecipients.length === 0) {
          if (!missingReviewersLogged) {
            missingReviewersLogged = true;
            notifyLogger.info(
              logFields(event, 0),
              `${LOG_PREFIX} APPROVAL_NOTIFY_TO is not configured; submission e-mails are skipped`
            );
          }
          return false;
        }
      } else if (event.type === 'reviewed') {
        if (!event.notes?.trim()) return false;
        if (event.actor.id === event.workflow.submittedBy) return false;
      } else if (event.type !== 'approved' && event.type !== 'published') {
        return false;
      }

      const details = await lookup(event.workflow);
      let recipients: string[];
      if (event.type === 'submitted') {
        recipients = config.reviewerRecipients;
      } else {
        if (!isSafeEmailAddress(details.submitterEmail)) {
          notifyLogger.info(
            logFields(event, 0),
            `${LOG_PREFIX} Submitter e-mail is missing or invalid; notification skipped`
          );
          return false;
        }
        recipients = [details.submitterEmail];
      }
      recipientCount = recipients.length;

      const filename = singleLine(details.filename ?? '') || event.workflow.uploadId;
      const message = composeMessage(event, filename, config.appPublicUrl);

      transport ??= createSmtpTransport(config);
      await transport.sendMail({
        from: config.from,
        to: recipients.join(', '),
        subject: message.subject,
        text: message.text,
        html: message.html,
      });

      notifyLogger.info(logFields(event, recipientCount), `${LOG_PREFIX} Notification sent`);
      return true;
    } catch (error) {
      try {
        notifyLogger.warn(
          logFields(event, recipientCount, error),
          `${LOG_PREFIX} Notification failed`
        );
      } catch {
        // A failing logger must not turn a courtesy e-mail into an error.
      }
      return false;
    }
  }

  return { notify };
}

let notifierSingleton: ApprovalNotifier | undefined;
let transitionLogger: ReportEmailLogger | undefined;

export function getApprovalNotifier(): ApprovalNotifier {
  notifierSingleton ??= createApprovalNotifier(parseApprovalNotificationConfig(process.env));
  return notifierSingleton;
}

/** Replaces (or with `undefined`, resets) the process-wide notifier. */
export function setApprovalNotifierForTests(
  notifier: ApprovalNotifier | undefined,
  logger?: ReportEmailLogger
): void {
  notifierSingleton = notifier;
  transitionLogger = logger;
}

function logTransitionFailure(event: ApprovalNotificationEvent, error: unknown): void {
  try {
    const target = transitionLogger ?? (defaultLogger as unknown as ReportEmailLogger);
    target.warn(logFields(event, 0, error), `${LOG_PREFIX} Notification dispatch failed`);
  } catch {
    // Never let logging break the caller.
  }
}

/**
 * Fire-and-forget entry point for approval-service, called after commit.
 * Never throws and never leaves an unhandled rejection.
 */
export function notifyApprovalTransition(event: ApprovalNotificationEvent): void {
  try {
    void getApprovalNotifier()
      .notify(event)
      .catch((error: unknown) => logTransitionFailure(event, error));
  } catch (error) {
    logTransitionFailure(event, error);
  }
}
