import { Module } from '@nestjs/common';
import { BillingClient } from '../clients/billing.client';
import { ChapaClient } from '../clients/chapa.client';
import { LifecycleClient } from '../clients/lifecycle.client';
import { NotificationClient } from '../clients/notification.client';
import { ServiceTokenService } from '../common/service-token.service';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

@Module({
  controllers: [PaymentsController],
  providers: [
    PrismaService,
    ServiceTokenService,
    ChapaClient,
    BillingClient,
    LifecycleClient,
    NotificationClient,
    PaymentsService,
  ],
})
export class PaymentsModule {}
