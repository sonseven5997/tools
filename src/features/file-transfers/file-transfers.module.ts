import { Module } from '@nestjs/common';
import { FileTransfersService } from './file-transfers.service.js';
import { FileTransferGateway } from './file-transfer.gateway.js';
import { FileTransferExceptionFilter } from './file-transfer.filter.js';

@Module({
  providers: [
    FileTransfersService,
    FileTransferGateway,
    FileTransferExceptionFilter,
  ],
})
export class FileTransfersModule {}
