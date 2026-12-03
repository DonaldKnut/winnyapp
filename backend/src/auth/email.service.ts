import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import nodemailer from "nodemailer";
import type { ContactDto } from "./dto/contact.dto";

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  async sendContactMessage(input: ContactDto): Promise<{ message: string }> {
    const host = process.env.SMTP_HOST?.trim();
    const port = Number(process.env.SMTP_PORT?.trim());
    const user = process.env.SMTP_USER?.trim();
    const password = process.env.SMTP_PASS;
    const from = process.env.MAIL_FROM?.trim() || user;
    const recipient = process.env.CONTACT_EMAIL?.trim();

    if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !user || !password || !from || !recipient) {
      throw new ServiceUnavailableException(
        "Contact email is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and CONTACT_EMAIL in backend/.env."
      );
    }

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass: password }
    });

    try {
      await transporter.sendMail({
        from,
        to: recipient,
        replyTo: input.email,
        subject: `Savor contact message from ${input.name.trim()}`,
        text: `From: ${input.name.trim()} <${input.email.trim()}>\n\n${input.message.trim()}`
      });
    } catch {
      this.logger.error("Could not deliver a contact message.");
      throw new ServiceUnavailableException(
        "We could not deliver your message right now. Please try again later."
      );
    }

    return { message: "Your message has been sent." };
  }
}
