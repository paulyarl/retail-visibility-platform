import { EmailProvider, SendEmailParams, EmailResult } from '../email-service';
import { logger } from '../../logger';

export class SESEmailProvider implements EmailProvider {
  private region: string;
  private accessKeyId: string;
  private secretAccessKey: string;
  private fromEmail: string;
  private fromName: string;

  constructor() {
    this.region = process.env.AWS_SES_REGION || process.env.AWS_REGION || 'us-east-1';
    this.accessKeyId = process.env.AWS_SES_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || '';
    this.secretAccessKey = process.env.AWS_SES_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY || '';
    this.fromEmail = process.env.AWS_SES_FROM_EMAIL || process.env.EMAIL_FROM || 'noreply@visibleshelf.com';
    this.fromName = process.env.AWS_SES_FROM_NAME || process.env.EMAIL_FROM_NAME || 'VisibleShelf';
  }

  async sendEmail(params: SendEmailParams): Promise<EmailResult> {
    try {
      if (!this.accessKeyId || !this.secretAccessKey) {
        throw new Error('AWS SES credentials not configured');
      }

      const ses = await this.getSESClient();
      
      const displayName = params.fromName ? `${this.fromName} ${params.fromName}` : this.fromName;
      const emailParams = {
        Source: `${displayName} <${params.from || this.fromEmail}>`,
        ...(params.replyTo ? { ReplyToAddresses: [params.replyTo] } : {}),
        Destination: {
          ToAddresses: [params.to],
          ...(params.cc ? { CcAddresses: Array.isArray(params.cc) ? params.cc : [params.cc] } : {}),
        },
        Message: {
          Subject: {
            Data: params.subject,
            Charset: 'UTF-8',
          },
          Body: {
            Html: {
              Data: params.html,
              Charset: 'UTF-8',
            },
            Text: {
              Data: params.text || this.stripHtml(params.html),
              Charset: 'UTF-8',
            },
          },
        },
      };

      const result = await ses.sendEmail(emailParams).promise();
      
      return {
        success: true,
        messageId: result.MessageId || 'unknown',
        provider: 'aws-ses',
      };
    } catch (error: any) {
      logger.error('[AWS SES] Email send failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      
      return {
        success: false,
        error: error.message || 'AWS SES send failed',
        provider: 'aws-ses',
      };
    }
  }

  async validateConfig(): Promise<boolean> {
    try {
      if (!this.accessKeyId || !this.secretAccessKey) {
        logger.error('[AWS SES] Credentials not configured', undefined);
        return false;
      }

      if (!this.fromEmail) {
        logger.error('[AWS SES] From email not configured', undefined);
        return false;
      }

      // Test credentials by checking sending quota
      const ses = await this.getSESClient();
      await ses.getSendQuota().promise();
      
      console.log('[AWS SES] Configuration validated successfully');
      return true;
    } catch (error) {
      logger.error('[AWS SES] Configuration validation error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return false;
    }
  }

  private async getSESClient() {
    try {
      // Dynamic import to avoid requiring AWS SDK when not used
      const AWS = require('aws-sdk');
      
      AWS.config.update({
        region: this.region,
        accessKeyId: this.accessKeyId,
        secretAccessKey: this.secretAccessKey,
      });

      return new AWS.SES({ apiVersion: '2010-12-01' });
    } catch (error) {
      throw new Error('AWS SDK not installed. Run: npm install aws-sdk');
    }
  }

  private stripHtml(html: string): string {
    return html
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
  }
}
