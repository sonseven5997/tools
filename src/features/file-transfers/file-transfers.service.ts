import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { generate } from 'random-words';
import { getRandomNumber } from '../../utils/index.js';
import { FileTransferSession } from './types/file-transfer-session.js';
import { FileTransferStatuses } from './types/file-transfer.status.js';

type HandleDisconnectReturnType = {
  receiverSocketId?: string;
  senderSocketId?: string;
  message?: string;
};

@Injectable()
export class FileTransfersService {
  private readonly sessionsByCode = new Map<string, FileTransferSession>();
  private readonly codeBySocketId = new Map<string, string>();
  private readonly MAX_CODE_GENERATE_ATTEMPT = 20;

  createSession(senderSocketId: string) {
    if (this.codeBySocketId.has(senderSocketId)) {
      throw new ConflictException('Session has already created');
    }

    const code = this.generateCode();

    if (this.sessionsByCode.has(code)) {
      throw new ConflictException('Could not generate valid code');
    }

    const session: FileTransferSession = {
      code,
      createdAt: new Date(),
      senderSocketId,
      status: FileTransferStatuses.WAITING,
    };

    this.sessionsByCode.set(code, session);
    this.codeBySocketId.set(senderSocketId, code);

    return code;
  }

  joinSession(receiverSocketId: string, code: string) {
    if (this.codeBySocketId.has(receiverSocketId)) {
      throw new ConflictException('This socket already has a session');
    }

    const session = this.sessionsByCode.get(code);
    if (!session) {
      throw new NotFoundException('The code is invalid');
    }
    if (session.status !== FileTransferStatuses.WAITING) {
      throw new ConflictException('This code is no longer available');
    }
    if (session.senderSocketId === receiverSocketId) {
      throw new ConflictException('Sender same as receiver');
    }

    session.receiverSocketId = receiverSocketId;
    session.status = FileTransferStatuses.PAIRED;
    this.codeBySocketId.set(receiverSocketId, code);

    return session.senderSocketId;
  }

  handleDisconnect(socketId: string): HandleDisconnectReturnType {
    const code = this.codeBySocketId.get(socketId);
    if (!code) return {};

    const session = this.sessionsByCode.get(code);

    if (!session) return {};

    this.sessionsByCode.delete(code);
    this.codeBySocketId.delete(session.senderSocketId);
    if (session.receiverSocketId) {
      this.codeBySocketId.delete(session.receiverSocketId);
    }

    if (
      session.status === FileTransferStatuses.PAIRED ||
      session.status === FileTransferStatuses.TRANSFERRING
    ) {
      if (socketId === session.senderSocketId) {
        return {
          receiverSocketId: session.receiverSocketId,
          message: 'Sender left',
        };
      }
      return {
        senderSocketId: session.senderSocketId,
        message: 'Receiver left',
      };
    }

    return {};
  }

  relayChunk(senderSocketId: string) {
    const code = this.codeBySocketId.get(senderSocketId);

    if (!code) {
      throw new ForbiddenException('Sender is not valid');
    }

    const session = this.sessionsByCode.get(code);

    if (!session) {
      throw new ForbiddenException('Sender is not valid');
    }

    if (session.senderSocketId !== senderSocketId) {
      throw new ForbiddenException('Sender is not valid');
    }

    if (
      session.status !== FileTransferStatuses.PAIRED &&
      session.status !== FileTransferStatuses.TRANSFERRING
    ) {
      throw new ConflictException('Transfer status is not valid');
    }

    if (session.status === FileTransferStatuses.PAIRED) {
      session.status = FileTransferStatuses.TRANSFERRING;
    }

    return { receiverSocketId: session.receiverSocketId as string };
  }

  confirmReceived(receiverSocketId: string) {
    const code = this.codeBySocketId.get(receiverSocketId);

    if (!code) {
      throw new ForbiddenException('Receiver is not valid');
    }

    const session = this.sessionsByCode.get(code);

    if (
      !session ||
      !session.receiverSocketId ||
      session.receiverSocketId !== receiverSocketId
    ) {
      throw new ForbiddenException('Receiver is not valid');
    }

    session.status = FileTransferStatuses.FINISHED;
    this.sessionsByCode.delete(code);
    this.codeBySocketId.delete(session.senderSocketId);
    this.codeBySocketId.delete(session.receiverSocketId);

    return { senderSocketId: session.senderSocketId, receiverSocketId };
  }

  private generateCode() {
    let attempt = 0;
    let code = `${getRandomNumber(0, 9)}-${generate()}-${generate()}`; // 1-hello-world

    while (
      this.sessionsByCode.has(code) &&
      attempt < this.MAX_CODE_GENERATE_ATTEMPT
    ) {
      code = `${getRandomNumber(0, 9)}-${generate()}-${generate()}`; // 1-hello-world
      attempt++;
    }
    return code;
  }
}
