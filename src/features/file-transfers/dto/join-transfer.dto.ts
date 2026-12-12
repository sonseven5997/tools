import { IsString } from 'class-validator';

export class JoinTransfer {
  @IsString()
  code: string;
}
