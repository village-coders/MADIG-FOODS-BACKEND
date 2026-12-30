import nodemailer from "nodemailer";
import { env } from "../config/env.js";

export interface SendVerificationCodeResult {
  delivered: boolean;
  provider: "resend" | "smtp" | "console";
  previewCode?: string;
}

function buildVerificationEmailHtml(code: string): string {
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #F8FAF7; border-radius: 16px; border: 1px solid #DCE8DD;">
      <div style="text-align: center; padding-bottom: 16px; border-bottom: 1px solid #E4ECE5;">
        <h2 style="margin: 0; color: #006B38; font-size: 22px; letter-spacing: 0.5px;">MADIG FOODS</h2>
        <p style="margin: 4px 0 0; color: #52665A; font-size: 12px;">Where Quality meets Flavour</p>
      </div>
      <div style="padding: 24px 8px; text-align: center;">
        <p style="margin: 0 0 12px; color: #112218; font-size: 15px;">Use this verification code to finish creating your MADIG FOODS customer account:</p>
        <div style="display: inline-block; background: #006B38; color: #FFFFFF; font-size: 30px; font-weight: 800; letter-spacing: 8px; padding: 14px 28px; border-radius: 12px; margin: 8px 0;">
          ${code}
        </div>
        <p style="margin: 16px 0 0; color: #52665A; font-size: 12px;">This code expires in 15 minutes. If you didn't request it, you can safely ignore this email.</p>
      </div>
    </div>
  `;
}

export async function sendVerificationCodeEmail(
  toEmail: string,
  code: string
): Promise<SendVerificationCodeResult> {
  const subject = `${code} is your MADIG FOODS verification code`;
  const html = buildVerificationEmailHtml(code);
  const text = `Your MADIG FOODS verification code is ${code}. It expires in 15 minutes.`;

  // Option 1: Resend HTTP API (great for Render free tier where outbound SMTP ports may be restricted)
  if (env.RESEND_API_KEY.trim()) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.SMTP_FROM,
        to: [toEmail],
        subject,
        html,
        text,
      }),
    });

    if (res.ok) {
      return { delivered: true, provider: "resend" };
    }
    console.error("[Email] Resend failed:", await res.text());
  }

  // Option 2: SMTP via Nodemailer
  if (env.SMTP_HOST.trim() && env.SMTP_USER.trim() && env.SMTP_PASS.trim()) {
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST.trim(),
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: {
        user: env.SMTP_USER.trim(),
        pass: env.SMTP_PASS.trim(),
      },
    });

    await transporter.sendMail({
      from: env.SMTP_FROM,
      to: toEmail,
      subject,
      text,
      html,
    });

    return { delivered: true, provider: "smtp" };
  }

  // Fallback when email provider is not yet configured in environment variables
  console.log(`[Email Fallback] Verification code for ${toEmail}: ${code}`);
  return {
    delivered: false,
    provider: "console",
    previewCode: code,
  };
}
