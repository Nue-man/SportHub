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
      service: process.env.SERVICE_NAME ?? 'notification-service',
      timestamp: new Date().toISOString(),
    };
  }

  @ApiBearerAuth()
  @Post('internal/notifications/send')
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({ summary: 'Deliver notification via email/in-app (INTERNAL_SERVICE only)' })
  sendPlaceholder() {
    return { status: 'NOT_IMPLEMENTED' };
  }
}
