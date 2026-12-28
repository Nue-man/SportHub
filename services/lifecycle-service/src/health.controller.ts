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
      service: process.env.SERVICE_NAME ?? 'lifecycle-service',
      timestamp: new Date().toISOString(),
    };
  }

  @ApiBearerAuth()
  @Post('internal/memberships/:id/apply-payment')
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({ summary: 'Internal payment application hook (INTERNAL_SERVICE only)' })
  applyPaymentPlaceholder(@Param('id') id: string) {
    return { status: 'NOT_IMPLEMENTED', membershipId: id };
  }
}
