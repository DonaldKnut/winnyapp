import {
  ConflictException,
  Injectable,
  UnauthorizedException
} from "@nestjs/common";
import { UserRole } from "@prisma/client";
import { JwtService } from "@nestjs/jwt";
import { compare, hash } from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
import type { JwtPayload, AuthUser } from "./auth.types";
import type { LoginDto } from "./dto/login.dto";
import type { RegisterDto } from "./dto/register.dto";

const safeUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true
} as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService
  ) {}

  async register(input: RegisterDto): Promise<{ message: string }> {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await hash(input.password, 12);

    try {
      await this.prisma.user.create({
        data: {
          name: input.name.trim(),
          email,
          passwordHash,
          emailVerified: true,
          role: UserRole.CUSTOMER
        }
      });
      return {
        message: "Your account has been created."
      };
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2002"
      ) {
        throw new ConflictException("An account with this email already exists.");
      }
      throw error;
    }
  }

  async login(input: LoginDto): Promise<{ user: AuthUser; token: string }> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email.trim().toLowerCase() }
    });
    if (!user || !(await compare(input.password, user.passwordHash))) {
      throw new UnauthorizedException("Email or password is incorrect.");
    }
    const safeUser: AuthUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    };
    return { user: safeUser, token: await this.createToken(safeUser) };
  }

  async becomeVendor(user: AuthUser): Promise<{ user: AuthUser; token: string }> {
    if (user.role !== UserRole.CUSTOMER) {
      throw new ConflictException("Only a customer account can become a vendor.");
    }
    const vendor: AuthUser = await this.prisma.user.update({
      where: { id: user.id },
      data: { role: UserRole.VENDOR },
      select: safeUserSelect
    });
    return { user: vendor, token: await this.createToken(vendor) };
  }

  async becomeDeliveryAgent(user: AuthUser): Promise<{ user: AuthUser; token: string }> {
    if (user.role !== UserRole.CUSTOMER) {
      throw new ConflictException("Only a customer account can become a delivery agent.");
    }
    const agent: AuthUser = await this.prisma.user.update({
      where: { id: user.id },
      data: { role: UserRole.DELIVERY_AGENT },
      select: safeUserSelect
    });
    return { user: agent, token: await this.createToken(agent) };
  }

  async findUser(id: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: safeUserSelect
    });
    if (!user) throw new UnauthorizedException("Your session is no longer valid.");
    return user;
  }

  private createToken(user: AuthUser): Promise<string> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role
    };
    return this.jwtService.signAsync(payload);
  }

}
