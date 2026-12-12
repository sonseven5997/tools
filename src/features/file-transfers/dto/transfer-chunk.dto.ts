import { IsBoolean, IsNumber, IsString } from 'class-validator';

export class TransferChunk {
  @IsString()
  data: string;

  @IsNumber()
  index: number;

  @IsBoolean()
  isLastChunk: boolean;

  @IsString()
  fileName: string;

  @IsNumber()
  total: number;
}
