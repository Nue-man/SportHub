import { Injectable } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

/**
 * Pure SMTP adapter (defaults to local Mailpit container on mailpit:1025).
 */
@Injectable()
export class SmtpMailerService {
  private transporter: Transporter | null = null;

  private getTransporter(): Transporter {
    if (!this.transporter) {
      const host = process.env.SMTP_HOST ?? 'localhost';
      const port = Number(process.env.SMTP_PORT ?? 1025);
      const user = process.env.SMTP_USER;
      const pass = process.env.SMTP_PASS;

      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        ignoreTLS: port === 1025,
        connectionTimeout: 4_000,
        greetingTimeout: 4_000,
        socketTimeout: 5_000,
        ...(user && pass ? { auth: { user, pass } } : {}),
      });
    }
    return this.transporter;
  }

  async sendEmail(message: EmailMessage): Promise<void> {
    const from = process.env.SMTP_FROM ?? 'noreply@sporthub.local';
    await this.getTransporter().sendMail({
      from,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
  }
}
