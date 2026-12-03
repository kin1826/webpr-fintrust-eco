import { beforeEach, describe, expect, it } from 'vitest';
import { previewStore } from '../previewStore';

function installMemorySessionStorage() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, val: string) => {
        store.set(key, val);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    },
  });
}

describe('previewStore P0 rules', () => {
  beforeEach(() => {
    installMemorySessionStorage();
  });

  it('filters public packages by normalized Vietnamese keyword and hides paused/expired/closed/suspended', async () => {
    const allRes = await apiPublicList();
    expect(allRes.length).toBe(4);
    expect(allRes.some((p) => p.id === 'pkg-hd-paused')).toBe(false);
    expect(allRes.some((p) => p.id === 'pkg-hd-expired')).toBe(false);
    expect(allRes.some((p) => p.id === 'pkg-ma-closed')).toBe(false);
    expect(allRes.some((p) => p.id === 'pkg-dg-suspended')).toBe(false);

    const searchRes = await previewStore.listPublicPackages({
      q: 'hai dang tieu dung',
    });
    expect(searchRes.ok).toBe(true);
    if (searchRes.ok) {
      expect(searchRes.data.map((p) => p.id)).toEqual(['pkg-hd-tieu-dung']);
    }
  });

  it('blocks publishing package when org is pending verification, succeeds after Admin approves', async () => {
    await previewStore.selectAccount('user-bm-owner', 'org-ben-may');
    const blocked = await previewStore.lenderChangePackageStatus(
      'pkg-bm-draft',
      'PUBLISH',
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe('CONFLICT');
    }

    await previewStore.selectAccount('user-admin', null);
    const approved = await previewStore.adminChangeOrganizationStatus(
      'org-ben-may',
      'APPROVE',
    );
    expect(approved.ok).toBe(true);

    await previewStore.selectAccount('user-bm-owner', 'org-ben-may');
    const published = await previewStore.lenderChangePackageStatus(
      'pkg-bm-draft',
      'PUBLISH',
    );
    expect(published.ok).toBe(true);

    const publicAfter = await apiPublicList();
    expect(publicAfter.some((p) => p.id === 'pkg-bm-draft')).toBe(true);
  });

  it('restricts Staff from package management and scopes applications to assignee', async () => {
    await previewStore.selectAccount('user-hd-staff', 'org-hai-dang');
    const pkgRes = await previewStore.lenderListPackages();
    expect(pkgRes.ok).toBe(false);
    if (!pkgRes.ok) {
      expect(pkgRes.error.code).toBe('FORBIDDEN');
    }

    const appsRes = await previewStore.lenderListApplications();
    expect(appsRes.ok).toBe(true);
    if (appsRes.ok) {
      expect(appsRes.data.length).toBeGreaterThan(0);
      expect(
        appsRes.data.every((a) => a.assigneeUserId === 'user-hd-staff'),
      ).toBe(true);
    }
  });

  it('only allows Admin to reset demo data and clears active session', async () => {
    await previewStore.selectAccount('user-hd-owner', 'org-hai-dang');
    const denied = await previewStore.resetDemo();
    expect(denied.ok).toBe(false);

    await previewStore.selectAccount('user-admin', null);
    const resetRes = await previewStore.resetDemo();
    expect(resetRes.ok).toBe(true);

    const sess = await previewStore.getSession();
    expect(sess.ok).toBe(true);
    if (sess.ok) {
      expect(sess.data).toBeNull();
    }
  });
});

async function apiPublicList() {
  const res = await previewStore.listPublicPackages();
  if (!res.ok) throw new Error(res.error.message);
  return res.data;
}
