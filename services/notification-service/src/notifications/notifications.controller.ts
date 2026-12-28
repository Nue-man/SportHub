import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppRole, AuthenticatedRequest, Roles } from '../auth/roles';
import {
  DeliveryLogQueryDto,
  NotificationQueryDto,
  SendNotificationDto,
} from './dto/notification.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  // Static routes registered before /notifications/:id/read
  @Get('notifications/me')
  @Roles(AppRole.MEMBER, AppRole.RECEPTIONIST, AppRole.ADMIN)
  @ApiOperation({ summary: 'List authenticated user in-app notifications' })
  getMyNotifications(
    @Req() req: AuthenticatedRequest,
    @Query() query: NotificationQueryDto,
  ) {
    return this.notificationsService.getMyNotifications(req.user, query);
  }

  @Get('notifications/logs')
  @Roles(AppRole.ADMIN)
  @ApiOperation({ summary: 'View notification delivery logs (ADMIN only)' })
  getDeliveryLogs(@Query() query: DeliveryLogQueryDto) {
    return this.notificationsService.getDeliveryLogs(query);
  }

  @Patch('notifications/:id/read')
  @Roles(AppRole.MEMBER, AppRole.RECEPTIONIST, AppRole.ADMIN)
  @ApiOperation({ summary: 'Mark own in-app notification as read' })
  markAsRead(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.notificationsService.markAsRead(id, req.user);
  }

  @Post('internal/notifications/send')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(AppRole.INTERNAL_SERVICE)
  @ApiOperation({
    summary: 'Send email and/or in-app notification (INTERNAL_SERVICE only)',
  })
  send(@Body() dto: SendNotificationDto) {
    return this.notificationsService.send(dto);
  }
}
