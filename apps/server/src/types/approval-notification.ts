import type { ApprovalActor, ApprovalWorkflow } from './approval';

/**
 * Approval transitions that may trigger a courtesy e-mail. `rejected` is
 * reserved for `workflow-completion` and is never sent today.
 */
export type ApprovalNotificationType =
  | 'submitted'
  | 'reviewed'
  | 'approved'
  | 'published'
  | 'rejected';

export interface ApprovalNotificationEvent {
  type: ApprovalNotificationType;
  workflow: ApprovalWorkflow;
  actor: ApprovalActor;
  notes?: string | null;
}

export interface ApprovalNotificationConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
  /** `APPROVAL_NOTIFY_TO`; empty means "submitted" e-mails are skipped. */
  reviewerRecipients: string[];
  /** `APP_PUBLIC_URL`; when set, e-mails link to `/admin/approvals`. */
  appPublicUrl?: string;
}
