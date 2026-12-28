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
      service: process.env.SERVICE_NAME ?? 'member-service',
      timestamp: new Date().toISOString(),
    };
  }

  @ApiBearerAuth()
  @Get('members/me/qr-status')
  @Roles(AppRole.MEMBER, AppRole.ADMIN)
  @ApiOperation({ summary: 'Check active QR card status (starter endpoint)' })
  getQrPlaceholder(@Req() req: AuthenticatedRequest) {
    return { status: 'NOT_IMPLEMENTED', userId: req.user.sub };
  }
}
