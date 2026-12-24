import { IsIn, IsOptional } from 'class-validator';
import { ALLOWED_FORMATS } from '../images.constants.js';

export class CompressImageDto {
  @IsOptional()
  @IsIn(ALLOWED_FORMATS)
  format: string;
}
