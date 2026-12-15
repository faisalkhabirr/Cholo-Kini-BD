import { env } from "@/lib/env";
import { EmailError, type EmailMessage, type EmailProvider, type EmailSendResult } from "./types";

function parseFrom(value: string): { name: string; email: string } {
  const match = value.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (match) {
    return { name: match[1] || env.STORE_NAME, email: match[2]! };
  }
  return { name: env.STORE_NAME, email: value.trim() };
}

export class ResendEmailProvider implements EmailProvider {
  readonly name = "resend";

  constructor(
    private readonly apiKey: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.apiKey}`,
      "content-type": "application/json",
    };
    if (message.idempotencyKey) {
      headers["Idempotency-Key"] = message.idempotencyKey;
    }

    const response = await this.fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify({
        from: message.from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new EmailError(
        "RESEND_FAILED",
        502,
        `Resend rejected the email (HTTP ${response.status}).`,
      );
    }

    const body = (await response.json()) as { id?: string };
    if (!body.id) {
      throw new EmailError("RESEND_INVALID_RESPONSE", 502, "Resend returned no message id.");
    }

    return { provider: this.name, providerMessageId: body.id };
  }
}

export class BrevoEmailProvider implements EmailProvider {
  readonly name = "brevo";

  constructor(
    private readonly apiKey: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const sender = parseFrom(message.from);

    const response = await this.fetcher("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": this.apiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender,
        to: [{ email: message.to }],
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text,
        ...(message.replyTo ? { replyTo: { email: message.replyTo } } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new EmailError(
        "BREVO_FAILED",
        502,
        `Brevo rejected the email (HTTP ${response.status}).`,
      );
    }

    const body = (await response.json()) as { messageId?: string };
    if (!body.messageId) {
      throw new EmailError("BREVO_INVALID_RESPONSE", 502, "Brevo returned no message id.");
    }

    return { provider: this.name, providerMessageId: body.messageId };
  }
}

export class CompositeEmailProvider implements EmailProvider {
  readonly name = "resend+brevo";

  constructor(private readonly providers: EmailProvider[]) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    let lastError: unknown = null;

    for (const provider of this.providers) {
      try {
        return await provider.send(message);
      } catch (error) {
        lastError = error;
      }
    }

    if (lastError instanceof EmailError) throw lastError;
    throw new EmailError("EMAIL_PROVIDER_FAILED", 502, "Email providers failed.");
  }
}

export function createEmailProvider(): EmailProvider | null {
  const providers: EmailProvider[] = [];

  if (env.RESEND_API_KEY) {
    providers.push(new ResendEmailProvider(env.RESEND_API_KEY));
  }
  if (env.BREVO_API_KEY) {
    providers.push(new BrevoEmailProvider(env.BREVO_API_KEY));
  }

  return providers.length > 0 ? new CompositeEmailProvider(providers) : null;
}
