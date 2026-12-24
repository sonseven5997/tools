import {
  Body,
  Controller,
  FileTypeValidator,
  HttpCode,
  MaxFileSizeValidator,
  ParseFilePipe,
  Post,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CompressImageDto } from './dto/compress-image.dto.js';
import { MAX_UPLOAD_BYTES } from './images.constants.js';
import { ImagesService } from './images.service.js';

@Controller('/images')
@UseInterceptors(
  FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }),
)
export class ImagesController {
  constructor(private readonly imagesService: ImagesService) {}
  @HttpCode(200)
  @Post('compress')
  async compress(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_UPLOAD_BYTES }),
          new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp)$/ }),
        ],
      }),
    )
    input: Express.Multer.File,
    @Body() options: CompressImageDto,
  ) {
    const result = await this.imagesService.compress(input, options);
    return new StreamableFile(result.buffer, {
      type: result.mimeType,
      disposition: `inline; filename="compressed.${result.extension}"`,
    });
  }
}
