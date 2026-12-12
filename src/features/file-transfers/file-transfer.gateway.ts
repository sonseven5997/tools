import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Socket, Server } from 'socket.io';
import { FileTransfersService } from './file-transfers.service.js';
import { UseFilters, UsePipes, ValidationPipe } from '@nestjs/common';
import { FileTransferExceptionFilter } from './file-transfer.filter.js';
import { JoinTransfer } from './dto/join-transfer.dto.js';
import { TransferChunk } from './dto/transfer-chunk.dto.js';

@WebSocketGateway({
  namespace: 'file-transfer',
  maxHttpBufferSize: 5 * 1024 * 1024,
})
@UseFilters(FileTransferExceptionFilter)
@UsePipes(new ValidationPipe({ whitelist: true }))
export class FileTransferGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  constructor(private readonly fileTransferService: FileTransfersService) {}

  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {}

  handleDisconnect(client: Socket) {
    const { message, receiverSocketId, senderSocketId } =
      this.fileTransferService.handleDisconnect(client.id);

    if (receiverSocketId) {
      this.server.to(receiverSocketId).emit('transfer-cancelled', message);
      this.server.in(receiverSocketId).disconnectSockets(true);
      return;
    }

    if (senderSocketId) {
      this.server.to(senderSocketId).emit('transfer-cancelled', message);
      this.server.to(senderSocketId).disconnectSockets(true);
      return;
    }
  }

  @SubscribeMessage('host')
  host(@ConnectedSocket() socket: Socket) {
    const code = this.fileTransferService.createSession(socket.id);

    return { event: 'hosted', data: { code } };
  }

  @SubscribeMessage('join')
  join(@ConnectedSocket() socket: Socket, @MessageBody() body: JoinTransfer) {
    const senderSocketId = this.fileTransferService.joinSession(
      socket.id,
      body.code,
    );

    this.server.to(senderSocketId).emit('receiver-ready');

    return { event: 'joined' };
  }

  @SubscribeMessage('chunk')
  chunk(@ConnectedSocket() socket: Socket, @MessageBody() body: TransferChunk) {
    const { receiverSocketId } = this.fileTransferService.relayChunk(socket.id);

    this.server.to(receiverSocketId).emit('chunk', body);
    return { event: 'sent' };
  }

  @SubscribeMessage('received')
  received(@ConnectedSocket() socket: Socket) {
    const { receiverSocketId, senderSocketId } =
      this.fileTransferService.confirmReceived(socket.id);

    this.server.to(senderSocketId).emit('transfer-complete');
    this.server.to(receiverSocketId).emit('transfer-complete');

    this.server.in(senderSocketId).disconnectSockets(true);
    this.server.in(receiverSocketId).disconnectSockets(true);
  }
}
