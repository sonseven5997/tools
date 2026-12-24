import { Module } from '@nestjs/common';
import { ImagesController } from './images.controller.js';
import { ImagesService } from './images.service.js';

@Module({
  providers: [ImagesService],
  controllers: [ImagesController],
})
export class ImagesModule {}
