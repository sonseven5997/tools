import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { BaseWsExceptionFilter, WsException } from '@nestjs/websockets';

@Injectable()
@Catch()
export class FileTransferExceptionFilter extends BaseWsExceptionFilter {
  private readonly logger = new Logger(FileTransferExceptionFilter.name);

  catch(exception: any, host: ArgumentsHost): void {
    if (exception instanceof WsException) {
      super.catch(exception, host);
      return;
    }

    const ws = host.switchToWs();
    const client = ws.getClient();

    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      const statusCode = exception.getStatus();
      const payload = {
        status: 'error',
        message: this.buildMessage(response, exception),
        statusCode,
      };

      client.emit('exception', payload);
      client.disconnect(true);
      return;
    }

    const payload = {
      status: 'error',
      message: 'Unknown error',
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    };
    this.logger.error(exception);
    client.emit('exception', payload);
  }

  private buildMessage(response: string | object, exception: HttpException) {
    if (typeof response === 'string') return response;

    const message = (response as { message?: string | string[] })?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return message.join(', ');
    return exception.message;
  }
}
