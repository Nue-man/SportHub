import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export const DEFAULT_ACTIVITIES = [
  { code: 'FOOTBALL', name: 'Football' },
  { code: 'BASKETBALL', name: 'Basketball' },
  { code: 'SWIMMING', name: 'Swimming' },
  { code: 'GYM', name: 'Gym' },
  { code: 'TENNIS', name: 'Tennis' },
] as const;

export const DEFAULT_PLANS = [
  { code: 'BASIC', name: 'Basic', activityLimit: 1, monthlyPrice: 1000 },
  { code: 'STANDARD', name: 'Standard', activityLimit: 3, monthlyPrice: 2000 },
  { code: 'PREMIUM', name: 'Premium', activityLimit: 5, monthlyPrice: 3000 },
] as const;

/**
 * Idempotent bootstrap seed for the 5 sports & 3 monthly plans.
 * Never overwrites Admin-customized monthly prices on existing plans.
 */
@Injectable()
export class BillingSeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(BillingSeedService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    if (!process.env.DATABASE_URL || process.env.SKIP_BILLING_SEED === 'true') {
      return;
    }
    try {
      await this.seedCatalog();
    } catch (err) {
      this.logger.warn(`Billing seed skipped: ${(err as Error).message}`);
    }
  }

  async seedCatalog() {
    for (const act of DEFAULT_ACTIVITIES) {
      await this.prisma.activity.upsert({
        where: { code: act.code },
        update: { name: act.name },
        create: { code: act.code, name: act.name, active: true },
      });
    }

    for (const plan of DEFAULT_PLANS) {
      const saved = await this.prisma.membershipPlan.upsert({
        where: { code: plan.code },
        update: {}, // preserve Admin-edited monthlyPrice!
        create: {
          code: plan.code,
          name: plan.name,
          activityLimit: plan.activityLimit,
          monthlyPrice: plan.monthlyPrice,
          currency: 'ETB',
          active: true,
        },
      });

      for (const act of DEFAULT_ACTIVITIES) {
        await this.prisma.planActivity.upsert({
          where: {
            planId_activityCode: { planId: saved.id, activityCode: act.code },
          },
          update: {},
          create: { planId: saved.id, activityCode: act.code },
        });
      }
    }

    this.logger.log('Seeded 5 SportHub activities and 3 monthly plans');
  }
}
