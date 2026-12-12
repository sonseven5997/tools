import { FileTransferStatuses } from "./file-transfer.status.js";

export interface FileTransferSession {
    code: string;
    senderSocketId: string;
    receiverSocketId?: string;
    status: FileTransferStatuses;
    createdAt: Date;
}