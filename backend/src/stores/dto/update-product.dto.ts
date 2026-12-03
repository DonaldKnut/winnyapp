import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
  ValidateIf
} from "class-validator";
import { ProductVariantDto } from "./product-variant.dto";

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(10000)
  price?: number;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  category?: string;

  @IsOptional()
  @IsString()
  @Matches(/^(https:\/\/\S+|\/uploads\/product-images\/[0-9a-f-]+\.(jpg|jpeg|png|webp))$/i)
  @MaxLength(500)
  image?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ProductVariantDto)
  variants?: ProductVariantDto[];
}
