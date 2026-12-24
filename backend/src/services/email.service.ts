
import { Resend } from "resend";
import nodemailer from "nodemailer";

export type EmailFailureReason =
  | "CONFIG_MISSING"
  | "INVALID_CREDENTIALS"
  | "INVALID_SENDER"
  | "RECIPIENT_RESTRICTED"
  | "INVALID_RECIPIENT"
  | "RATE_LIMITED"
  | "PROVIDER_UNAVAILABLE"
  | "UNKNOWN";

export class EmailDeliveryError extends Error {
  readonly reason: EmailFailureReason;
  readonly statusCode: number | null;

  constructor(reason: EmailFailureReason, statusCode: number | null = null) {
    super(`Email delivery failed: ${reason}`);
    this.name = "EmailDeliveryError";
    this.reason = reason;
    this.statusCode = statusCode;
    Object.setPrototypeOf(this, EmailDeliveryError.prototype);
  }
}

/* ------------------------------------------------------------------ */
/* Shared email content                                                */
/* ------------------------------------------------------------------ */

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildVerificationContent(fullName: string, code: string) {
  const safeName = escapeHtml(fullName);

  return {
    subject: "Your Market OS verification code",
    text: `Hello ${fullName},

Your Market OS email verification code is: ${code}

This code expires in 10 minutes.

If you did not create this account, you can ignore this email.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:30px;color:#17251d">
        <h2 style="color:#008751">MARKET OS</h2>
        <h3>Verify your email address</h3>
        <p>Hello ${safeName},</p>
        <p>Use this code to verify your email address:</p>
        <div style="background:#f1f7f3;padding:20px;text-align:center;border-radius:12px;font-size:32px;font-weight:bold;letter-spacing:10px;color:#008751">
          ${code}
        </div>
        <p>This code expires in <strong>10 minutes</strong>.</p>
        <p>If you did not create this account, you can ignore this email.</p>
        <p style="color:#777;font-size:12px">MARKET OS &mdash; One system for your business.</p>
      </div>
    `,
  };
}

type EmailContent = ReturnType<typeof buildVerificationContent>;

/* ------------------------------------------------------------------ */
/* Provider 1: Resend                                                  */
/* ------------------------------------------------------------------ */

type ResendProviderError = {
  name?: string;
  message?: string;
  statusCode?: number | null;
};

function classifyResendError(error: ResendProviderError): EmailFailureReason {
  const status = error.statusCode ?? null;
  const name = (error.name ?? "").toLowerCase();
  const message = (error.message ?? "").toLowerCase();

  if (
    status === 401 ||
    name === "missing_api_key" ||
    name === "invalid_api_key" ||
    name === "restricted_api_key"
  ) {
    return "INVALID_CREDENTIALS";
  }

  // The shared testing sender can only deliver to the
  // email address that owns the Resend account.
  if (
    status === 403 &&
    (message.includes("testing emails") ||
      message.includes("your own email") ||
      message.includes("verify a domain"))
  ) {
    return "RECIPIENT_RESTRICTED";
  }

  if (
    name === "invalid_from_address" ||
    message.includes("domain is not verified") ||
    message.includes("`from`")
  ) {
    return "INVALID_SENDER";
  }

  if (status === 429 || name.includes("rate_limit") || name.includes("quota")) {
    return "RATE_LIMITED";
  }

  if (status === 422 && message.includes("`to`")) {
    return "INVALID_RECIPIENT";
  }

  if (status !== null && status >= 500) {
    return "PROVIDER_UNAVAILABLE";
  }

  return "UNKNOWN";
}

async function sendWithResend(
  to: string,
  content: EmailContent
): Promise<string | null> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim();

  if (!apiKey || !fromEmail) {
    console.error("Resend configuration is missing:", {
      hasApiKey: Boolean(apiKey),
      hasFromEmail: Boolean(fromEmail),
    });
    throw new EmailDeliveryError("CONFIG_MISSING");
  }

  const resend = new Resend(apiKey);

  let response;

  try {
    response = await resend.emails.send({
      from: `MARKET OS <${fromEmail}>`,
      to,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
  } catch (networkError) {
    console.error("Resend request failed before a response was received:", {
      type: networkError instanceof Error ? networkError.name : "unknown",
      message:
        networkError instanceof Error ? networkError.message : "unknown",
    });
    throw new EmailDeliveryError("PROVIDER_UNAVAILABLE");
  }

  const { data, error } = response;

  if (error) {
    const providerError = error as ResendProviderError;
    const reason = classifyResendError(providerError);

    console.error("Resend delivery failed:", {
      reason,
      statusCode: providerError.statusCode ?? null,
      name: providerError.name ?? null,
      message: providerError.message ?? null,
    });

    throw new EmailDeliveryError(reason, providerError.statusCode ?? null);
  }

  return data?.id ?? null;
}

/* ------------------------------------------------------------------ */
/* Provider 2: SMTP (Gmail, Brevo, Zoho, etc.)                         */
/* ------------------------------------------------------------------ */

type SmtpProviderError = {
  code?: string;
  responseCode?: number;
  command?: string;
  message?: string;
};

function classifySmtpError(error: SmtpProviderError): EmailFailureReason {
  const code = (error.code ?? "").toUpperCase();
  const responseCode = error.responseCode ?? null;
  const message = (error.message ?? "").toLowerCase();

  if (code === "EAUTH" || responseCode === 535 || responseCode === 534) {
    return "INVALID_CREDENTIALS";
  }

  if (
    message.includes("limit exceeded") ||
    message.includes("rate limit") ||
    message.includes("too many") ||
    responseCode === 421 ||
    responseCode === 450 ||
    responseCode === 451 ||
    responseCode === 452
  ) {
    return "RATE_LIMITED";
  }

  if (
    code === "EENVELOPE" ||
    responseCode === 550 ||
    responseCode === 551 ||
    responseCode === 553 ||
    responseCode === 501
  ) {
    return "INVALID_RECIPIENT";
  }

  if (
    code === "ECONNECTION" ||
    code === "ETIMEDOUT" ||
    code === "ESOCKET" ||
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "EDNS"
  ) {
    return "PROVIDER_UNAVAILABLE";
  }

  return "UNKNOWN";
}

async function sendWithSmtp(
  to: string,
  content: EmailContent
): Promise<string | null> {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  let pass = process.env.SMTP_PASS?.trim();
  const fromEmail = (process.env.SMTP_FROM_EMAIL ?? user)?.trim();
  const port = Number(process.env.SMTP_PORT ?? 465);
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE.trim().toLowerCase() === "true"
      : port === 465;

  if (!host || !user || !pass || !fromEmail || !Number.isFinite(port)) {
    console.error("SMTP configuration is missing or invalid:", {
      hasHost: Boolean(host),
      hasUser: Boolean(user),
      hasPass: Boolean(pass),
      hasFromEmail: Boolean(fromEmail),
      portIsValid: Number.isFinite(port),
    });
    throw new EmailDeliveryError("CONFIG_MISSING");
  }

  // Google displays App Passwords in four groups separated by spaces.
  if (host.toLowerCase().includes("gmail")) {
    pass = pass.replace(/\s+/g, "");
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  try {
    const info = await transporter.sendMail({
      from: `MARKET OS <${fromEmail}>`,
      to,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });

    return typeof info.messageId === "string" ? info.messageId : null;
  } catch (smtpError) {
    const details = smtpError as SmtpProviderError;
    const reason = classifySmtpError(details);

    // Safe to log: no password and no verification code.
    console.error("SMTP delivery failed:", {
      reason,
      code: details.code ?? null,
      responseCode: details.responseCode ?? null,
      command: details.command ?? null,
      message: details.message ?? null,
    });

    throw new EmailDeliveryError(reason, details.responseCode ?? null);
  }
}

/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Provider 3: Brevo API                                               */
/* ------------------------------------------------------------------ */

async function sendWithBrevo(
  to: string,
  content: EmailContent
): Promise<string | null> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const fromEmail = process.env.BREVO_FROM_EMAIL?.trim();

  if (!apiKey || !fromEmail) {
    console.error("Brevo configuration is missing:", {
      hasApiKey: Boolean(apiKey),
      hasFromEmail: Boolean(fromEmail),
    });
    throw new EmailDeliveryError("CONFIG_MISSING");
  }

  let response: Response;

  try {
    response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: "MARKET OS", email: fromEmail },
        to: [{ email: to }],
        subject: content.subject,
        textContent: content.text,
        htmlContent: content.html,
      }),
    });
  } catch (error) {
    console.error("Brevo request failed:", {
      message: error instanceof Error ? error.message : "Network error",
    });
    throw new EmailDeliveryError("PROVIDER_UNAVAILABLE");
  }

  const responseText = await response.text();
  let result: { messageId?: string; code?: string; message?: string } = {};

  try {
    result = responseText ? JSON.parse(responseText) : {};
  } catch {
    result = {};
  }

  if (!response.ok) {
    const message = result.message ?? "";
    const lowerMessage = message.toLowerCase();
    let reason: EmailFailureReason = "UNKNOWN";

    if (response.status === 401) reason = "INVALID_CREDENTIALS";
    else if (response.status === 403) reason = "INVALID_SENDER";
    else if (response.status === 429) reason = "RATE_LIMITED";
    else if (response.status >= 500) reason = "PROVIDER_UNAVAILABLE";
    else if (lowerMessage.includes("sender") || lowerMessage.includes("from")) {
      reason = "INVALID_SENDER";
    } else if (
      lowerMessage.includes("recipient") ||
      lowerMessage.includes("email address")
    ) {
      reason = "INVALID_RECIPIENT";
    }

    console.error("Brevo delivery failed:", {
      reason,
      statusCode: response.status,
      code: result.code ?? null,
      message: result.message ?? null,
    });

    throw new EmailDeliveryError(reason, response.status);
  }

  return result.messageId ?? null;
}
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export async function sendVerificationEmail(
  email: string,
  fullName: string,
  code: string
) {
  const provider = (process.env.EMAIL_PROVIDER ?? "resend")
    .trim()
    .toLowerCase();

  const content = buildVerificationContent(fullName, code);

  if (provider === "brevo") {
    return { id: await sendWithBrevo(email, content) };
  }

  if (provider === "smtp") {
    return { id: await sendWithSmtp(email, content) };
  }

  if (provider === "resend") {
    return { id: await sendWithResend(email, content) };
  }

  console.error('EMAIL_PROVIDER must be "smtp" or "resend".');
  throw new EmailDeliveryError("CONFIG_MISSING");
}

function buildPasswordResetContent(
  fullName: string,
  resetUrl: string
) {
  const safeName = escapeHtml(fullName);
  const safeUrl = escapeHtml(resetUrl);

  return {
    subject: "Reset your Market OS password",
    text: `Hello ${fullName},

We received a request to reset your Market OS password.

Open this link to create a new password:

${resetUrl}

This link expires in 15 minutes.

If you did not request this change, ignore this email.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:30px;color:#17251d">
        <h2 style="color:#008751">MARKET OS</h2>
        <h3>Reset your password</h3>
        <p>Hello ${safeName},</p>
        <p>We received a request to reset your Market OS password.</p>
        <p>Click the button below to create a new password:</p>
        <div style="text-align:center;margin:30px 0">
          <a href="${safeUrl}"
             style="background:#008751;color:white;padding:15px 25px;text-decoration:none;border-radius:8px;font-weight:bold">
            Reset Password
          </a>
        </div>
        <p>This link expires in <strong>15 minutes</strong>.</p>
        <p>If you did not request this change, you can safely ignore this email.</p>
        <p style="color:#777;font-size:12px">MARKET OS &mdash; One system for your business.</p>
      </div>
    `,
  };
}

export async function sendPasswordResetEmail(
  email: string,
  fullName: string,
  resetUrl: string
) {
  const provider = (process.env.EMAIL_PROVIDER ?? "resend")
    .trim()
    .toLowerCase();

  const content = buildPasswordResetContent(fullName, resetUrl);

  if (provider === "brevo") {
    return { id: await sendWithBrevo(email, content) };
  }

  if (provider === "smtp") {
    return { id: await sendWithSmtp(email, content) };
  }

  if (provider === "resend") {
    return { id: await sendWithResend(email, content) };
  }

  throw new EmailDeliveryError("CONFIG_MISSING");
}
