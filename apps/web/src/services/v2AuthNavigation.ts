import type { V2Role } from '../types/v2Auth';

export function homePathForRole(role: V2Role): string {
  switch (role) {
    case 'PLATFORM_ADMIN':
      return '/admin';
    case 'LENDER_OWNER':
    case 'LENDER_MANAGER':
    case 'LENDER_STAFF':
      return '/lender';
    case 'BORROWER':
      return '/account';
  }
}

export function canRoleAccessPath(role: V2Role, pathname: string): boolean {
  if (pathname.startsWith('/admin')) {
    return role === 'PLATFORM_ADMIN';
  }
  if (pathname.startsWith('/lender')) {
    if (
      role !== 'LENDER_OWNER' &&
      role !== 'LENDER_MANAGER' &&
      role !== 'LENDER_STAFF'
    ) {
      return false;
    }
    if (
      role === 'LENDER_STAFF' &&
      (pathname.startsWith('/lender/staff') ||
        pathname.startsWith('/lender/organization') ||
        pathname.startsWith('/lender/packages/new') ||
        pathname.includes('/edit'))
    ) {
      return false;
    }
    return true;
  }
  if (pathname.startsWith('/account')) {
    return role === 'BORROWER';
  }
  return true;
}

export function resolvePostLoginPath(
  role: V2Role,
  requestedFrom?: string | null,
): string {
  if (
    requestedFrom &&
    requestedFrom.startsWith('/') &&
    !requestedFrom.startsWith('//') &&
    !requestedFrom.startsWith('/login') &&
    !requestedFrom.startsWith('/register') &&
    !requestedFrom.startsWith('/demo') &&
    canRoleAccessPath(role, requestedFrom)
  ) {
    return requestedFrom;
  }
  return homePathForRole(role);
}
