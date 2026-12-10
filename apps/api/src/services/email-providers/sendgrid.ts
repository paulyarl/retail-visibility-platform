import { EmailProvider, SendEmailParams, EmailResult } from '../email-service';
import { logger } from '../../logger';

export class SendGridEmailProvider implements EmailProvider {
  private apiKey: string;
  private fromEmail: string;
  private fromName: string;

  constructor() {
    this.apiKey = process.env.SENDGRID_API_KEY || '';
    this.fromEmail = process.env.SENDGRID_FROM_EMAIL || process.env.EMAIL_FROM || 'noreply@visibleshelf.com';
    this.fromName = process.env.SENDGRID_FROM_NAME || process.env.EMAIL_FROM_NAME || 'VisibleShelf';
  }

  async sendEmail(params: SendEmailParams): Promise<EmailResult> {
    try {
      if (!this.apiKey) {
        throw new Error('SendGrid API key not configured');
      }

      const sgMail = await this.getSendGridClient();
      
      const message = {
        to: params.to,
        ...(params.cc ? { cc: params.cc } : {}),
        from: {
          email: params.from || this.fromEmail,
          name: params.fromName ? `${this.fromName} ${params.fromName}` : this.fromName,
        },
        ...(params.replyTo ? { reply_to: { email: params.replyTo } } : {}),
        subject: params.subject,
        html: params.html,
        text: params.text || this.stripHtml(params.html),
        ...(params.attachments?.length
          ? {
              attachments: params.attachments.map((a) => ({
                content: Buffer.isBuffer(a.content) ? a.content.toString('base64') : a.content,
                filename: a.filename,
                type: a.contentType,
                disposition: a.contentId ? 'inline' : 'attachment',
                ...(a.contentId ? { content_id: a.contentId } : {}),
              })),
            }
          : {}),
      };

      const [response] = await sgMail.send(message);
      
      return {
        success: true,
        messageId: response.headers['x-message-id'] || 'unknown',
        provider: 'sendgrid',
      };
    } catch (error: any) {
      logger.error('[SendGrid] Email send failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      
      return {
        success: false,
        error: error.message || 'SendGrid send failed',
        provider: 'sendgrid',
      };
    }
  }

  async validateConfig(): Promise<boolean> {
    try {
      if (!this.apiKey) {
        logger.error('[SendGrid] API key not configured', undefined);
        return false;
      }

      if (!this.fromEmail) {
        logger.error('[SendGrid] From email not configured', undefined);
        return false;
      }

      // Test API key by making a simple API call
      const response = await fetch('https://api.sendgrid.com/v3/user/account', {
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        logger.error('[SendGrid] API key validation failed:', undefined, { error: { name: 'Error', message: String(response.status) } });
        return false;
      }

      console.log('[SendGrid] Configuration validated successfully');
      return true;
    } catch (error) {
      logger.error('[SendGrid] Configuration validation error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return false;
    }
  }

  private async getSendGridClient() {
    try {
      // Dynamic import to avoid requiring SendGrid when not used
      const sgMail = require('@sendgrid/mail');
      sgMail.setApiKey(this.apiKey);
      return sgMail;
    } catch (error) {
      throw new Error('SendGrid package not installed. Run: npm install @sendgrid/mail');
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
