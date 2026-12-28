import { Controller, Get, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppRole, AuthenticatedRequest, Public, Roles } from './auth/roles';

@ApiTags('health')
@Controller()
export class HealthController {
  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Service liveness/readiness check' })
  health() {
    return {
      status: 'ok',
      service: process.env.SERVICE_NAME ?? 'billing-service',
      timestamp: new Date().toISOString(),
    };
  }

  @ApiBearerAuth()
  @Get('internal/invoices/:id/purchase-details')
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({ summary: 'Authoritative purchase details incl. selectedActivities (INTERNAL_SERVICE only)' })
  getPurchaseDetailsPlaceholder(@Param('id') id: string) {
    return { status: 'NOT_IMPLEMENTED', invoiceId: id };
  }
}
