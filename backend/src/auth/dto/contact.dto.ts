import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";

export class ContactDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(1200)
  message!: string;
}
