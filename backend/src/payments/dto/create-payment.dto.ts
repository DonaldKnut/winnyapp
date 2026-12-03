import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested
} from "class-validator";
import { PaymentProvider } from "@prisma/client";

export class PaymentOrderLineDto {
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  variantId?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  quantity!: number;
}

export class CreatePaymentDto {
  @IsEnum(PaymentProvider)
  provider!: PaymentProvider;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  customerName!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(300)
  deliveryAddress!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PaymentOrderLineDto)
  items!: PaymentOrderLineDto[];
}

export class VerifyPaymentDto {
  @IsString()
  @MinLength(10)
  @MaxLength(120)
  reference!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  transactionId?: string;
}
