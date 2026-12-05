import type {
  ApplicationStatus,
  CheckOutcome,
  EffectivePackageStatus,
  MockTransactionStatus,
  OrganizationStatus,
  SessionRole,
  WorkProgress,
} from '../types/contracts';
import {
  labelApplicationStatus,
  labelCheckOutcome,
  labelOrgStatus,
  labelPackageStatus,
  labelRole,
  labelTransactionStatus,
  labelWorkProgress,
} from '../utils/format';

type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'demo';

export function Badge({
  tone,
  children,
}: {
  tone: BadgeTone;
  children: string;
}) {
  return <span className={`ft-badge ft-badge-${tone}`}>{children}</span>;
}

export function DemoDataBadge({ label = 'Dữ liệu giả lập' }: { label?: string }) {
  return <Badge tone="demo">{label}</Badge>;
}

export function OrgStatusBadge({
  status,
}: {
  status: OrganizationStatus | 'CLOSED';
}) {
  const toneMap: Record<OrganizationStatus | 'CLOSED', BadgeTone> = {
    DRAFT: 'neutral',
    PENDING_VERIFICATION: 'warning',
    ACTIVE: 'success',
    REJECTED: 'danger',
    SUSPENDED: 'danger',
    CLOSED: 'neutral',
  };
  return <Badge tone={toneMap[status]}>{labelOrgStatus(status)}</Badge>;
}

export function PackageStatusBadge({
  status,
}: {
  status: EffectivePackageStatus;
}) {
  const toneMap: Record<EffectivePackageStatus, BadgeTone> = {
    DRAFT: 'neutral',
    OPEN: 'success',
    PAUSED: 'warning',
    CLOSED: 'neutral',
    EXPIRED: 'danger',
  };
  return <Badge tone={toneMap[status]}>{labelPackageStatus(status)}</Badge>;
}

export function ApplicationStatusBadge({
  status,
}: {
  status: ApplicationStatus;
}) {
  const toneMap: Record<ApplicationStatus, BadgeTone> = {
    SUBMITTED: 'info',
    ANALYZING: 'warning',
    WAITING_FINTRUST_ADMIN: 'warning',
    FINTRUST_APPROVED: 'success',
    FINTRUST_DECLINED: 'danger',
    NEEDS_MORE_INFO: 'warning',
    ASSESSING: 'warning',
    DECISION_PENDING: 'warning',
    APPROVED: 'success',
    REJECTED: 'danger',
    CANCELLED: 'neutral',
  };
  return <Badge tone={toneMap[status]}>{labelApplicationStatus(status)}</Badge>;
}

export function WorkProgressBadge({ progress }: { progress: WorkProgress }) {
  const toneMap: Record<WorkProgress, BadgeTone> = {
    NEW: 'info',
    IN_PROGRESS: 'warning',
    NEEDS_MANAGER: 'danger',
  };
  return <Badge tone={toneMap[progress]}>{labelWorkProgress(progress)}</Badge>;
}

export function RoleBadge({ role }: { role: SessionRole }) {
  const toneMap: Record<SessionRole, BadgeTone> = {
    LENDER_OWNER: 'info',
    LENDER_MANAGER: 'success',
    LENDER_STAFF: 'neutral',
    PLATFORM_ADMIN: 'warning',
    BORROWER: 'demo',
  };
  return <Badge tone={toneMap[role]}>{labelRole(role)}</Badge>;
}

export function CheckOutcomeBadge({ outcome }: { outcome: CheckOutcome }) {
  const toneMap: Record<CheckOutcome, BadgeTone> = {
    PASS: 'success',
    FAIL: 'danger',
    UNKNOWN: 'warning',
  };
  return <Badge tone={toneMap[outcome]}>{labelCheckOutcome(outcome)}</Badge>;
}

export function TransactionStatusBadge({
  status,
}: {
  status: MockTransactionStatus;
}) {
  const toneMap: Record<MockTransactionStatus, BadgeTone> = {
    PENDING: 'warning',
    CONFIRMED: 'success',
    FAILED: 'danger',
  };
  return (
    <Badge tone={toneMap[status]}>{labelTransactionStatus(status)}</Badge>
  );
}
