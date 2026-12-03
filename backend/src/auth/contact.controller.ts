import { Body, Controller, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { ContactDto } from "./dto/contact.dto";
import { EmailService } from "./email.service";

@Controller("contact")
export class ContactController {
  constructor(private readonly emailService: EmailService) {}

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  sendMessage(@Body() input: ContactDto) {
    return this.emailService.sendContactMessage(input);
  }
}
