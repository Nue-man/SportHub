import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppRole, AuthenticatedUser } from '../auth/roles';
import { LifecycleClient } from '../clients/lifecycle.client';
import { NotificationClient } from '../clients/notification.client';
import { PrismaService } from '../prisma/prisma.service';
import { QrCryptoService } from '../qr/qr-crypto.service';
import {
  CreateMemberDto,
  MemberQueryDto,
  QrVerificationOutcome,
  SportActivityCode,
  UpdateMemberProfileDto,
} from './dto/member.dto';

export interface MemberResponse {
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

export interface QrDisplayResponse {
  token: string;
  memberNumber: string;
  issuedAt: Date;
}

export interface QrVerifyResponse {
  outcome: QrVerificationOutcome;
  memberId: string | null;
  memberNumber?: string | null;
  fullName?: string | null;
  activityCode: SportActivityCode;
}

const NOT_ACTIVE_STATUSES = new Set([
  'PENDING_APPROVAL',
  'AWAITING_PAYMENT',
  'REJECTED',
]);

@Injectable()
export class MembersService {
  private readonly logger = new Logger(MembersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly qrCrypto: QrCryptoService,
    private readonly lifecycleClient: LifecycleClient,
    private readonly notificationClient: NotificationClient,
  ) {}

  private isStaff(user: AuthenticatedUser): boolean {
    return (
      user.roles.includes(AppRole.ADMIN) ||
      user.roles.includes(AppRole.RECEPTIONIST)
    );
  }

  private generateMemberNumber(): string {
    const year = new Date().getUTCFullYear();
    const suffix = randomBytes(3).toString('hex').toUpperCase();
    return `SH-${year}-${suffix}`;
  }

  private toMemberResponse(member: {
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
  }): MemberResponse {
    return {
      id: member.id,
      keycloakUserId: member.keycloakUserId,
      memberNumber: member.memberNumber,
      email: member.email,
      createdAt: member.createdAt,
      profile: member.profile
        ? {
            fullName: member.profile.fullName,
            phone: member.profile.phone,
            emergencyContact: member.profile.emergencyContact,
            address: member.profile.address,
            updatedAt: member.profile.updatedAt,
          }
        : null,
    };
  }

  async registerMember(
    dto: CreateMemberDto,
    actor: AuthenticatedUser,
    correlationId?: string,
  ): Promise<MemberResponse> {
    const staff = this.isStaff(actor);
    if (!staff && dto.keycloakUserId && dto.keycloakUserId !== actor.sub) {
      throw new ForbiddenException('Members may only register their own account');
    }

    const keycloakUserId = staff
      ? dto.keycloakUserId?.trim() || `assisted:${randomBytes(16).toString('hex')}`
      : actor.sub;

    const email = dto.email.trim().toLowerCase();
    let created: Awaited<ReturnType<typeof this.prisma.member.create>> & {
      profile: {
        fullName: string;
        phone: string | null;
        emergencyContact: string | null;
        address: string | null;
        updatedAt: Date;
      } | null;
    };

    try {
      created = await this.prisma.member.create({
        data: {
          keycloakUserId,
          memberNumber: this.generateMemberNumber(),
          email,
          profile: {
            create: {
              fullName: dto.fullName.trim(),
              phone: dto.phone?.trim() || null,
              emergencyContact: dto.emergencyContact?.trim() || null,
              address: dto.address?.trim() || null,
            },
          },
        },
        include: { profile: true },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException('A member with this email or account already exists');
      }
      throw err;
    }

    this.logger.log(`Registered member ${created.id} (${created.memberNumber})`);

    await this.notificationClient.sendBestEffort(
      {
        recipientUserId: created.keycloakUserId,
        recipientEmail: created.email,
        eventType: 'MEMBER_REGISTERED',
        subject: 'Welcome to SportHub!',
        body: `Hello ${created.profile?.fullName ?? 'Member'}, your SportHub profile (${created.memberNumber}) has been created.`,
        channels: ['EMAIL', 'IN_APP'],
      },
      correlationId,
    );

    return this.toMemberResponse(created);
  }

  async listMembers(query: MemberQueryDto): Promise<{
    items: MemberResponse[];
    total: number;
    limit: number;
    offset: number;
  }> {
    const limit = query.limit ?? 25;
    const offset = query.offset ?? 0;
    const search = query.search?.trim();

    const where: Prisma.MemberWhereInput = search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { memberNumber: { contains: search, mode: 'insensitive' } },
            { profile: { fullName: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {};

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.member.findMany({
        where,
        include: { profile: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.member.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toMemberResponse(row)),
      total,
      limit,
      offset,
    };
  }

  async getMe(actor: AuthenticatedUser): Promise<MemberResponse> {
    const member = await this.prisma.member.findUnique({
      where: { keycloakUserId: actor.sub },
      include: { profile: true },
    });
    if (!member) {
      throw new NotFoundException('Member profile not found for current user');
    }
    return this.toMemberResponse(member);
  }

  async updateMe(
    dto: UpdateMemberProfileDto,
    actor: AuthenticatedUser,
  ): Promise<MemberResponse> {
    const existing = await this.prisma.member.findUnique({
      where: { keycloakUserId: actor.sub },
      include: { profile: true },
    });
    if (!existing) {
      throw new NotFoundException('Member profile not found for current user');
    }

    const updated = await this.prisma.member.update({
      where: { id: existing.id },
      data: {
        profile: {
          upsert: {
            create: {
              fullName: dto.fullName?.trim() || existing.email,
              phone: dto.phone?.trim() ?? null,
              emergencyContact: dto.emergencyContact?.trim() ?? null,
              address: dto.address?.trim() ?? null,
            },
            update: {
              ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
              ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
              ...(dto.emergencyContact !== undefined
                ? { emergencyContact: dto.emergencyContact.trim() || null }
                : {}),
              ...(dto.address !== undefined
                ? { address: dto.address.trim() || null }
                : {}),
            },
          },
        },
      },
      include: { profile: true },
    });

    return this.toMemberResponse(updated);
  }

  async getById(id: string, actor: AuthenticatedUser): Promise<MemberResponse> {
    const member = await this.prisma.member.findUnique({
      where: { id },
      include: { profile: true },
    });
    if (!member) {
      throw new NotFoundException('Member not found');
    }

    if (!this.isStaff(actor) && member.keycloakUserId !== actor.sub) {
      throw new ForbiddenException('You may only view your own member record');
    }

    return this.toMemberResponse(member);
  }

  async getMemberInternal(id: string) {
    const member = await this.prisma.member.findUnique({
      where: { id },
      include: { profile: true },
    });
    if (!member) {
      throw new NotFoundException('Member not found');
    }
    return {
      id: member.id,
      keycloakUserId: member.keycloakUserId,
      memberNumber: member.memberNumber,
      email: member.email,
      fullName: member.profile?.fullName ?? null,
    };
  }

  private async assertOwnerOrAdmin(memberId: string, actor: AuthenticatedUser) {
    const member = await this.prisma.member.findUnique({
      where: { id: memberId },
    });
    if (!member) {
      throw new NotFoundException('Member not found');
    }
    const isAdmin = actor.roles.includes(AppRole.ADMIN);
    if (!isAdmin && member.keycloakUserId !== actor.sub) {
      throw new ForbiddenException('Only the member or an ADMIN may perform this action');
    }
    return member;
  }

  /**
   * GET /members/me/qr
   * Decrypts the member's active AES-256-GCM QR token so they can display it on any
   * logged-in device. Refuses to return revoked tokens.
   */
  async getMyActiveQr(actor: AuthenticatedUser): Promise<QrDisplayResponse> {
    const member = await this.prisma.member.findUnique({
      where: { keycloakUserId: actor.sub },
    });
    if (!member) {
      throw new NotFoundException('Member profile not found');
    }

    const activeToken = await this.prisma.qrToken.findFirst({
      where: { memberId: member.id, isActive: true, revokedAt: null },
      orderBy: { issuedAt: 'desc' },
    });

    if (!activeToken) {
      const latestRevoked = await this.prisma.qrToken.findFirst({
        where: { memberId: member.id, revokedAt: { not: null } },
        orderBy: { revokedAt: 'desc' },
      });
      throw new NotFoundException({
        code: latestRevoked ? 'QR_REVOKED' : 'QR_NOT_AVAILABLE',
        message: latestRevoked
          ? 'Your QR membership card has been revoked and cannot be displayed.'
          : 'No active QR membership card found. Generate one first.',
      });
    }

    const rawToken = this.qrCrypto.decryptToken({
      encryptedToken: activeToken.encryptedToken,
      encryptionIv: activeToken.encryptionIv,
      encryptionAuthTag: activeToken.encryptionAuthTag,
    });

    // NEVER log rawToken!
    return {
      token: rawToken,
      memberNumber: member.memberNumber,
      issuedAt: activeToken.issuedAt,
    };
  }

  /**
   * POST /members/:id/qr/generate
   * Generates the initial QR token. Stays unchanged across renewals; use /regenerate to rotate.
   */
  async generateQr(
    memberId: string,
    actor: AuthenticatedUser,
  ): Promise<QrDisplayResponse> {
    const member = await this.assertOwnerOrAdmin(memberId, actor);

    const existingActive = await this.prisma.qrToken.findFirst({
      where: { memberId: member.id, isActive: true, revokedAt: null },
    });
    if (existingActive) {
      throw new ConflictException(
        'An active QR card already exists. Use /qr/regenerate to issue a replacement.',
      );
    }

    const rawToken = this.qrCrypto.generateRawToken();
    const tokenHash = this.qrCrypto.hashToken(rawToken);
    const encrypted = this.qrCrypto.encryptToken(rawToken);

    const created = await this.prisma.qrToken.create({
      data: {
        memberId: member.id,
        tokenHash,
        encryptedToken: encrypted.encryptedToken,
        encryptionIv: encrypted.encryptionIv,
        encryptionAuthTag: encrypted.encryptionAuthTag,
        isActive: true,
      },
    });

    // Log token ID only — NEVER raw token!
    this.logger.log(`Generated QR tokenId=${created.id} for memberId=${member.id}`);

    return {
      token: rawToken,
      memberNumber: member.memberNumber,
      issuedAt: created.issuedAt,
    };
  }

  /**
   * POST /members/:id/qr/regenerate
   * Deactivates any previous active token and issues a brand-new QR token atomically.
   */
  async regenerateQr(
    memberId: string,
    actor: AuthenticatedUser,
  ): Promise<QrDisplayResponse> {
    const member = await this.assertOwnerOrAdmin(memberId, actor);

    const rawToken = this.qrCrypto.generateRawToken();
    const tokenHash = this.qrCrypto.hashToken(rawToken);
    const encrypted = this.qrCrypto.encryptToken(rawToken);
    const now = new Date();

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.qrToken.updateMany({
        where: { memberId: member.id, isActive: true },
        data: {
          isActive: false,
          revokedAt: now,
          revokedBy: actor.sub,
          revocationReason: 'REGENERATED',
        },
      });

      return tx.qrToken.create({
        data: {
          memberId: member.id,
          tokenHash,
          encryptedToken: encrypted.encryptedToken,
          encryptionIv: encrypted.encryptionIv,
          encryptionAuthTag: encrypted.encryptionAuthTag,
          isActive: true,
        },
      });
    });

    this.logger.log(
      `Regenerated QR tokenId=${created.id} for memberId=${member.id} by actorId=${actor.sub}`,
    );

    return {
      token: rawToken,
      memberNumber: member.memberNumber,
      issuedAt: created.issuedAt,
    };
  }

  /**
   * POST /members/:id/qr/revoke (ADMIN only, mandatory reason)
   * Revoked tokens must never be displayed or accepted during verification.
   */
  async revokeQr(
    memberId: string,
    reason: string,
    actor: AuthenticatedUser,
    correlationId?: string,
  ): Promise<{ memberId: string; revoked: true; revokedAt: Date; revokedBy: string }> {
    const trimmedReason = reason?.trim() ?? '';
    if (trimmedReason.length < 5) {
      throw new BadRequestException('A revocation reason (at least 5 characters) is required');
    }

    const member = await this.prisma.member.findUnique({ where: { id: memberId } });
    if (!member) {
      throw new NotFoundException('Member not found');
    }

    const now = new Date();
    const result = await this.prisma.qrToken.updateMany({
      where: { memberId: member.id, isActive: true, revokedAt: null },
      data: {
        isActive: false,
        revokedAt: now,
        revokedBy: actor.sub,
        revocationReason: trimmedReason,
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('No active QR token found to revoke for this member');
    }

    this.logger.log(
      `Revoked ${result.count} QR token(s) for memberId=${member.id} by adminId=${actor.sub}`,
    );

    await this.notificationClient.sendBestEffort(
      {
        recipientUserId: member.keycloakUserId,
        recipientEmail: member.email,
        eventType: 'QR_REVOKED',
        subject: 'Your SportHub QR Card Was Revoked',
        body: `Your QR membership card has been revoked by an administrator. Reason: ${trimmedReason}`,
        channels: ['EMAIL', 'IN_APP'],
      },
      correlationId,
    );

    return {
      memberId: member.id,
      revoked: true,
      revokedAt: now,
      revokedBy: actor.sub,
    };
  }

  /**
   * POST /members/qr/verify (ADMIN and RECEPTIONIST only; rate-limited 30/min)
   * Looks up SHA-256 token_hash only (never decrypts), checks live Lifecycle entitlement,
   * fails closed (503) if Lifecycle is unavailable, and NEVER logs the raw token.
   */
  async verifyQr(
    rawToken: string,
    activityCode: SportActivityCode,
    correlationId?: string,
  ): Promise<QrVerifyResponse> {
    const tokenHash = this.qrCrypto.hashToken(rawToken);
    const tokenRecord = await this.prisma.qrToken.findUnique({
      where: { tokenHash },
      include: { member: { include: { profile: true } } },
    });

    if (!tokenRecord || !tokenRecord.isActive || tokenRecord.revokedAt !== null) {
      this.logger.log(`QR verification outcome=INVALID activity=${activityCode}`);
      return {
        outcome: QrVerificationOutcome.INVALID,
        memberId: null,
        activityCode,
      };
    }

    // Live check against C2 lifecycle-service (throws 503 if unavailable -> fail closed)
    const entitlement = await this.lifecycleClient.checkEntitlement(
      tokenRecord.memberId,
      activityCode,
      correlationId,
    );

    const outcome = this.mapOutcome(entitlement.status, entitlement.activityAllowed);

    // Log token ID & outcome only — NEVER raw token!
    this.logger.log(
      `QR verification tokenId=${tokenRecord.id} memberId=${tokenRecord.memberId} outcome=${outcome} activity=${activityCode}`,
    );

    return {
      outcome,
      memberId: tokenRecord.memberId,
      memberNumber: tokenRecord.member.memberNumber,
      fullName: tokenRecord.member.profile?.fullName ?? null,
      activityCode,
    };
  }

  private mapOutcome(status: string, activityAllowed: boolean): QrVerificationOutcome {
    if (NOT_ACTIVE_STATUSES.has(status)) return QrVerificationOutcome.NOT_ACTIVE;
    if (status === 'EXPIRED') return QrVerificationOutcome.EXPIRED;
    if (status === 'SUSPENDED') return QrVerificationOutcome.SUSPENDED;
    if (status === 'TERMINATED') return QrVerificationOutcome.TERMINATED;
    if (status === 'ACTIVE') {
      return activityAllowed
        ? QrVerificationOutcome.VALID
        : QrVerificationOutcome.ACTIVITY_NOT_ALLOWED;
    }
    return QrVerificationOutcome.NOT_ACTIVE;
  }
}
