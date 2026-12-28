import { Module } from '@nestjs/common';
import { BillingClient } from '../clients/billing.client';
import { MemberClient } from '../clients/member.client';
import { NotificationClient } from '../clients/notification.client';
import { ServiceTokenService } from '../common/service-token.service';
import { PrismaService } from '../prisma/prisma.service';
import { LifecycleController } from './lifecycle.controller';
import { LifecycleService } from './lifecycle.service';

@Module({
  controllers: [LifecycleController],
  providers: [
    PrismaService,
    ServiceTokenService,
    MemberClient,
    BillingClient,
    NotificationClient,
    LifecycleService,
  ],
})
export class LifecycleModule {}
