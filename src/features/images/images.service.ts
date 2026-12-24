import {
  BadRequestException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CompressImageDto } from './dto/compress-image.dto.js';
import sharp from 'sharp';
import {
  ALLOWED_FORMATS,
  DEFAULT_MAX_QUALITY,
  MAX_OUTPUT_BYTES,
  MAX_RESIZE_SCALE,
  MIN_QUALITY,
  MIN_RESIZE_SCALE,
  QUALITY_STEP,
  SCALE_STEP,
} from './images.constants.js';

type OutputFormat = 'jpeg' | 'png' | 'webp';
type ImageSize = { width: number; height: number };
type DecodedImage = {
  data: Buffer;
  width: number;
  height: number;
  channels: 1 | 2 | 3 | 4;
};
type FitAttempt = {
  buffer: Buffer | null;
  probeBytes: number;
  quality: number;
  size?: ImageSize;
};

@Injectable()
export class ImagesService {
  async compress(
    file: Express.Multer.File,
    options: CompressImageDto,
  ): Promise<{
    buffer: Buffer<ArrayBufferLike>;
    mimeType: string;
    extension: OutputFormat;
  }> {
    try {
      const { format: defaultFormat } = await sharp(file.buffer).metadata();
      const outputFormat = (options.format ?? defaultFormat) as OutputFormat;

      if (!ALLOWED_FORMATS.includes(defaultFormat)) {
        throw new BadRequestException();
      }

      const decoded = await this.decode(file.buffer);
      let attempt = await this.encodeToFit(decoded, outputFormat);
      let output = attempt.buffer;

      if (!output) {
        let scale = this.estimateScale(attempt.probeBytes);
        let fittedScale: number | null = null;

        while (scale >= MIN_RESIZE_SCALE && !output) {
          attempt = await this.encodeToFit(
            decoded,
            outputFormat,
            this.scaleSize(decoded, scale),
          );
          output = attempt.buffer;

          if (output) {
            fittedScale = scale;
          } else {
            scale = this.roundScale(scale - SCALE_STEP);
          }
        }

        if (output && fittedScale !== null) {
          let largerScale = this.roundScale(fittedScale + SCALE_STEP);

          while (largerScale <= MAX_RESIZE_SCALE) {
            const largerAttempt = await this.encodeToFit(
              decoded,
              outputFormat,
              this.scaleSize(decoded, largerScale),
            );

            if (!largerAttempt.buffer) {
              break;
            }

            attempt = largerAttempt;
            output = largerAttempt.buffer;
            largerScale = this.roundScale(largerScale + SCALE_STEP);
          }
        }
      }

      if (!output) {
        throw new UnprocessableEntityException();
      }

      if (outputFormat === 'jpeg') {
        const mozjpegOutput = await this.encode(
          decoded,
          'jpeg',
          attempt.quality,
          attempt.size,
          true,
        );

        if (mozjpegOutput.length <= MAX_OUTPUT_BYTES) {
          output = mozjpegOutput;
        }
      }

      return {
        buffer: output,
        mimeType: `image/${outputFormat}`,
        extension: outputFormat,
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof UnprocessableEntityException
      ) {
        throw error;
      }
      throw new BadRequestException();
    }
  }

  private async decode(input: Buffer): Promise<DecodedImage> {
    const { data, info } = await sharp(input)
      .rotate()
      .raw()
      .toBuffer({ resolveWithObject: true });

    return {
      data,
      width: info.width,
      height: info.height,
      channels: info.channels,
    };
  }

  private async encodeToFit(
    decoded: DecodedImage,
    format: OutputFormat,
    size?: ImageSize,
  ): Promise<FitAttempt> {
    if (format === 'png') {
      const candidate = await this.encode(
        decoded,
        format,
        DEFAULT_MAX_QUALITY,
        size,
      );

      return {
        buffer: candidate.length <= MAX_OUTPUT_BYTES ? candidate : null,
        probeBytes: candidate.length,
        quality: DEFAULT_MAX_QUALITY,
        size,
      };
    }

    const smallest = await this.encode(decoded, format, MIN_QUALITY, size);

    if (smallest.length > MAX_OUTPUT_BYTES) {
      return {
        buffer: null,
        probeBytes: smallest.length,
        quality: MIN_QUALITY,
        size,
      };
    }

    let quality = DEFAULT_MAX_QUALITY;
    let best = smallest;
    let bestQuality = MIN_QUALITY;

    while (quality > MIN_QUALITY) {
      const candidate = await this.encode(decoded, format, quality, size);

      if (candidate.length <= MAX_OUTPUT_BYTES) {
        best = candidate;
        bestQuality = quality;
        break;
      }

      quality -= QUALITY_STEP;
    }

    return {
      buffer: best,
      probeBytes: smallest.length,
      quality: bestQuality,
      size,
    };
  }

  private async encode(
    decoded: DecodedImage,
    format: OutputFormat,
    quality: number,
    size?: ImageSize,
    mozjpeg = false,
  ): Promise<Buffer> {
    let pipeline = sharp(decoded.data, {
      raw: {
        width: decoded.width,
        height: decoded.height,
        channels: decoded.channels,
      },
    });

    if (size) {
      pipeline = pipeline.resize({
        width: size.width,
        height: size.height,
        fit: 'inside',
        withoutEnlargement: true,
      });
    }

    if (format === 'jpeg') {
      pipeline = pipeline.jpeg({ quality, mozjpeg });
    } else if (format === 'png') {
      pipeline = pipeline.png({ compressionLevel: 9 });
    } else {
      pipeline = pipeline.webp({ quality });
    }

    return pipeline.toBuffer();
  }

  private estimateScale(probeBytes: number): number {
    if (probeBytes <= 0) {
      return MAX_RESIZE_SCALE;
    }

    const estimated = Math.sqrt(MAX_OUTPUT_BYTES / probeBytes);
    return this.roundScale(
      Math.min(MAX_RESIZE_SCALE, Math.max(MIN_RESIZE_SCALE, estimated)),
    );
  }

  private scaleSize(decoded: DecodedImage, scale: number): ImageSize {
    return {
      width: Math.max(1, Math.round(decoded.width * scale)),
      height: Math.max(1, Math.round(decoded.height * scale)),
    };
  }

  private roundScale(scale: number): number {
    return Math.round(scale * 100) / 100;
  }
}
