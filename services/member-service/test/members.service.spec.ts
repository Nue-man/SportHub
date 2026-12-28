import { randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AppRole, AuthenticatedUser } from '../src/auth/roles';
import { LifecycleClient } from '../src/clients/lifecycle.client';
import { NotificationClient } from '../src/clients/notification.client';
import {
  QrVerificationOutcome,
  SportActivityCode,
} from '../src/members/dto/member.dto';
import { MembersService } from '../src/members/members.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { QrCryptoService } from '../src/qr/qr-crypto.service';

interface MemberRow {
  id: string;
  keycloakUserId: string;
  memberNumber: string;
  email: string;
  createdAt: Date;
  profile: {
    fullName: string;
    phone: string | null;
    emergencyContact: string | null;
    address: string | null;
    updatedAt: Date;
  } | null;
}

interface QrRow {
  id: string;
  memberId: string;
  tokenHash: string;
  encryptedToken: string;
  encryptionIv: string;
  encryptionAuthTag: string;
  isActive: boolean;
  issuedAt: Date;
  revokedAt: Date | null;
  revokedBy: string | null;
  revocationReason: string | null;
}

function createInMemoryPrisma() {
  const members: MemberRow[] = [];
  const qrTokens: QrRow[] = [];

  const api: Record<string, any> = {
    member: {
      create: jest.fn(async ({ data }) => {
        if (
          members.some(
            (m) => m.email === data.email || m.keycloakUserId === data.keycloakUserId,
          )
        ) {
          const err = new Error('Unique violation') as Error & { code?: string };
          err.code = 'P2002';
          throw err;
        }
        const row: MemberRow = {
          id: randomUUID(),
          keycloakUserId: data.keycloakUserId,
          memberNumber: data.memberNumber,
          email: data.email,
          createdAt: new Date(),
          profile: {
            fullName: data.profile.create.fullName,
            phone: data.profile.create.phone,
            emergencyContact: data.profile.create.emergencyContact,
            address: data.profile.create.address,
            updatedAt: new Date(),
          },
        };
        members.push(row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }) => {
        return (
          members.find(
            (m) =>
              (where.id && m.id === where.id) ||
              (where.keycloakUserId && m.keycloakUserId === where.keycloakUserId),
          ) ?? null
        );
      }),
      findMany: jest.fn(async () => members),
      count: jest.fn(async () => members.length),
      update: jest.fn(async ({ where, data }) => {
        const m = members.find((r) => r.id === where.id)!;
        const upd = data.profile.upsert.update;
        m.profile = { ...m.profile!, ...upd, updatedAt: new Date() };
        return m;
      }),
    },
    qrToken: {
      findFirst: jest.fn(async ({ where }) => {
        const matches = qrTokens.filter((q) => {
          if (where.memberId && q.memberId !== where.memberId) return false;
          if (where.isActive !== undefined && q.isActive !== where.isActive) return false;
          if (where.revokedAt === null && q.revokedAt !== null) return false;
          if (where.revokedAt?.not === null && q.revokedAt === null) return false;
          return true;
        });
        return matches[matches.length - 1] ?? null;
      }),
      findUnique: jest.fn(async ({ where }) => {
        const q = qrTokens.find((r) => r.tokenHash === where.tokenHash);
        if (!q) return null;
        return { ...q, member: members.find((m) => m.id === q.memberId)! };
      }),
      create: jest.fn(async ({ data }) => {
        const row: QrRow = {
          id: randomUUID(),
          memberId: data.memberId,
          tokenHash: data.tokenHash,
          encryptedToken: data.encryptedToken,
          encryptionIv: data.encryptionIv,
          encryptionAuthTag: data.encryptionAuthTag,
          isActive: data.isActive,
          issuedAt: new Date(),
          revokedAt: null,
          revokedBy: null,
          revocationReason: null,
        };
        qrTokens.push(row);
        return row;
      }),
      updateMany: jest.fn(async ({ where, data }) => {
        let count = 0;
        for (const q of qrTokens) {
          if (where.memberId && q.memberId !== where.memberId) continue;
          if (where.isActive !== undefined && q.isActive !== where.isActive) continue;
          if (where.revokedAt === null && q.revokedAt !== null) continue;
          Object.assign(q, data);
          count++;
        }
        return { count };
      }),
    },
    $transaction: jest.fn(async (arg: any) => {
      if (typeof arg === 'function') return arg(api);
      return Promise.all(arg);
    }),
    _store: { members, qrTokens },
  };

  return api;
}

describe('MembersService (v3.0 rules)', () => {
  const memberUser: AuthenticatedUser = { sub: 'kc-member-1', roles: [AppRole.MEMBER] };
  const otherMember: AuthenticatedUser = { sub: 'kc-member-2', roles: [AppRole.MEMBER] };
  const receptionist: AuthenticatedUser = { sub: 'kc-recep-1', roles: [AppRole.RECEPTIONIST] };
  const admin: AuthenticatedUser = { sub: 'kc-admin-1', roles: [AppRole.ADMIN] };

  let prisma: ReturnType<typeof createInMemoryPrisma>;
  let lifecycle: jest.Mocked<LifecycleClient>;
  let notif: jest.Mocked<NotificationClient>;
  let service: MembersService;
  let logSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env.QR_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    prisma = createInMemoryPrisma();
    lifecycle = { checkEntitlement: jest.fn() } as unknown as jest.Mocked<LifecycleClient>;
    notif = { sendBestEffort: jest.fn().mockResolvedValue(undefined) } as unknown as jest.Mocked<NotificationClient>;
    service = new MembersService(
      prisma as unknown as PrismaService,
      new QrCryptoService(),
      lifecycle,
      notif,
    );
    logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  it('registers member self-service and sends best-effort welcome notification', async () => {
    const created = await service.registerMember(
      { fullName: 'Abebe Tesfaye', email: 'ABEBE@sporthub.local', phone: '+251911000001' },
      memberUser,
    );
    expect(created.email).toBe('abebe@sporthub.local');
    expect(created.keycloakUserId).toBe(memberUser.sub);
    expect(created.memberNumber).toMatch(/^SH-\d{4}-[0-9A-F]{6}$/);
    expect(notif.sendBestEffort).toHaveBeenCalledTimes(1);
  });

  it('prevents member from registering another user ID and enforces getById ownership', async () => {
    await expect(
      service.registerMember(
        { fullName: 'Evil', email: 'e@sporthub.local', keycloakUserId: 'other-id' },
        memberUser,
      ),
    ).rejects.toThrow(ForbiddenException);

    const created = await service.registerMember(
      { fullName: 'Abebe', email: 'abebe@sporthub.local' },
      memberUser,
    );
    await expect(service.getById(created.id, otherMember)).rejects.toThrow(ForbiddenException);
    expect((await service.getById(created.id, receptionist)).id).toBe(created.id);
  });

  it('generates QR with SHA-256 hash + AES-256-GCM copy, allows multi-device GET, never logs raw token', async () => {
    const member = await service.registerMember(
      { fullName: 'Sara', email: 'sara@sporthub.local' },
      memberUser,
    );

    // Receptionist cannot generate QR
    await expect(service.generateQr(member.id, receptionist)).rejects.toThrow(ForbiddenException);

    const generated = await service.generateQr(member.id, memberUser);
    const stored = prisma._store.qrTokens[0];

    expect(stored.tokenHash).not.toBe(generated.token);
    expect(stored.encryptedToken).not.toContain(generated.token);

    // Duplicate generate rejected (QR remains unchanged on renewals!)
    await expect(service.generateQr(member.id, memberUser)).rejects.toThrow(ConflictException);

    // Multi-device GET /members/me/qr returns the exact same token
    const view1 = await service.getMyActiveQr(memberUser);
    const view2 = await service.getMyActiveQr(memberUser);
    expect(view1.token).toBe(generated.token);
    expect(view2.token).toBe(generated.token);

    // Raw token NEVER appears in logs
    for (const call of logSpy.mock.calls) {
      expect(String(call[0])).not.toContain(generated.token);
    }
  });

  it('regenerates QR atomically and invalidates the old token immediately', async () => {
    const member = await service.registerMember(
      { fullName: 'Dawit', email: 'dawit@sporthub.local' },
      memberUser,
    );
    const first = await service.generateQr(member.id, memberUser);
    const second = await service.regenerateQr(member.id, memberUser);

    expect(second.token).not.toBe(first.token);
    expect((await service.getMyActiveQr(memberUser)).token).toBe(second.token);

    const oldCheck = await service.verifyQr(first.token, SportActivityCode.FOOTBALL);
    expect(oldCheck.outcome).toBe(QrVerificationOutcome.INVALID);

    lifecycle.checkEntitlement.mockResolvedValue({ status: 'ACTIVE', activityAllowed: true });
    const newCheck = await service.verifyQr(second.token, SportActivityCode.FOOTBALL);
    expect(newCheck.outcome).toBe(QrVerificationOutcome.VALID);
  });

  it('revokes QR with mandatory reason, blocks display AND verification, and never logs token', async () => {
    const member = await service.registerMember(
      { fullName: 'Hana', email: 'hana@sporthub.local' },
      memberUser,
    );
    const qr = await service.generateQr(member.id, memberUser);

    await expect(service.revokeQr(member.id, 'bad', admin)).rejects.toThrow(BadRequestException);

    const rev = await service.revokeQr(member.id, 'Lost phone reported at front desk', admin);
    expect(rev.revoked).toBe(true);
    expect(rev.revokedBy).toBe(admin.sub);

    await expect(service.getMyActiveQr(memberUser)).rejects.toThrow(NotFoundException);

    const verifyRes = await service.verifyQr(qr.token, SportActivityCode.GYM);
    expect(verifyRes.outcome).toBe(QrVerificationOutcome.INVALID);

    for (const call of logSpy.mock.calls) {
      expect(String(call[0])).not.toContain(qr.token);
    }
  });

  it('maps all 7 verification outcomes (incl. NOT_ACTIVE) and fails closed on 503', async () => {
    const member = await service.registerMember(
      { fullName: 'Test', email: 'test@sporthub.local' },
      memberUser,
    );
    const qr = await service.generateQr(member.id, memberUser);

    const cases: Array<[string, boolean, QrVerificationOutcome]> = [
      ['PENDING_APPROVAL', false, QrVerificationOutcome.NOT_ACTIVE],
      ['AWAITING_PAYMENT', false, QrVerificationOutcome.NOT_ACTIVE],
      ['REJECTED', false, QrVerificationOutcome.NOT_ACTIVE],
      ['EXPIRED', false, QrVerificationOutcome.EXPIRED],
      ['SUSPENDED', false, QrVerificationOutcome.SUSPENDED],
      ['TERMINATED', false, QrVerificationOutcome.TERMINATED],
      ['ACTIVE', false, QrVerificationOutcome.ACTIVITY_NOT_ALLOWED],
      ['ACTIVE', true, QrVerificationOutcome.VALID],
    ];

    for (const [status, activityAllowed, expected] of cases) {
      lifecycle.checkEntitlement.mockResolvedValueOnce({ status, activityAllowed });
      const res = await service.verifyQr(qr.token, SportActivityCode.SWIMMING);
      expect(res.outcome).toBe(expected);
    }

    // Unknown token -> INVALID without calling Lifecycle
    const beforeCalls = lifecycle.checkEntitlement.mock.calls.length;
    const unknown = await service.verifyQr('unknown-token-value', SportActivityCode.GYM);
    expect(unknown.outcome).toBe(QrVerificationOutcome.INVALID);
    expect(lifecycle.checkEntitlement).toHaveBeenCalledTimes(beforeCalls);

    // Lifecycle down -> fail closed with 503 ServiceUnavailableException
    lifecycle.checkEntitlement.mockRejectedValueOnce(
      new ServiceUnavailableException('down'),
    );
    await expect(
      service.verifyQr(qr.token, SportActivityCode.SWIMMING),
    ).rejects.toThrow(ServiceUnavailableException);
  });
});
