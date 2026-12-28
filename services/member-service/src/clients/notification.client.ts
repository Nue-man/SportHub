import { Injectable, Logger } from '@nestjs/common';
import { ServiceTokenService } from '../common/service-token.service';

export interface SendNotificationPayload {
  recipientUserId: string;
  recipientEmail: string;
  eventType: string;
  subject: string;
  body: string;
  channels?: ('EMAIL' | 'IN_APP')[];
}

/**
 * Best-effort REST client for C5 notification-service.
 * Failures are logged as warnings and NEVER roll back member registration or QR operations.
 */
@Injectable()
export class NotificationClient {
  private readonly logger = new Logger(NotificationClient.name);

  constructor(private readonly serviceToken: ServiceTokenService) {}

  async sendBestEffort(
    payload: SendNotificationPayload,
    correlationId?: string,
  ): Promise<void> {
    const baseUrl = process.env.NOTIFICATION_SERVICE_URL;
    if (!baseUrl) {
      this.logger.warn('NOTIFICATION_SERVICE_URL not configured; skipping notification');
      return;
    }

    try {
      const token = await this.serviceToken.getAccessToken();
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      };
      if (correlationId) headers['X-Correlation-Id'] = correlationId;

      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/internal/notifications/send`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(2_500),
      });

      if (!res.ok) {
        this.logger.warn(
          `notification-service returned HTTP ${res.status} for event=${payload.eventType}`,
        );
      }
    } catch (err) {
      this.logger.warn(
        `Failed to send notification event=${payload.eventType}: ${(err as Error).message}`,
      );
    }
  }
}
