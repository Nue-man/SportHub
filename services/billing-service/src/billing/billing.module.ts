import { Module } from '@nestjs/common';
import { LifecycleClient } from '../clients/lifecycle.client';
import { ServiceTokenService } from '../common/service-token.service';
import { PrismaService } from '../prisma/prisma.service';
import { BillingSeedService } from './billing-seed.service';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';

@Module({
  controllers: [BillingController],
  providers: [
    PrismaService,
    ServiceTokenService,
    LifecycleClient,
    BillingSeedService,
    BillingService,
  ],
})
export class BillingModule {}
