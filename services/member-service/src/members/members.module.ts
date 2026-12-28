import { Module } from '@nestjs/common';
import { LifecycleClient } from '../clients/lifecycle.client';
import { NotificationClient } from '../clients/notification.client';
import { ServiceTokenService } from '../common/service-token.service';
import { PrismaService } from '../prisma/prisma.service';
import { QrCryptoService } from '../qr/qr-crypto.service';
import { MembersController } from './members.controller';
import { MembersService } from './members.service';

@Module({
  controllers: [MembersController],
  providers: [
    PrismaService,
    QrCryptoService,
    ServiceTokenService,
    LifecycleClient,
    NotificationClient,
    MembersService,
  ],
})
export class MembersModule {}
