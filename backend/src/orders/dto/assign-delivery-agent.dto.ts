import { IsNotEmpty, IsString, ValidateIf } from "class-validator";

export class AssignDeliveryAgentDto {
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @IsNotEmpty()
  agentId!: string | null;
}
