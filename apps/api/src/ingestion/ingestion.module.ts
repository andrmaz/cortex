import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prisma.module";
import { DocumentIngestionService } from "./document-ingestion.service";
import { EmbeddingModule } from "./embedding.module";
import { IngestionQueueService } from "./ingestion-queue.service";
import { IngestionWorker } from "./ingestion.worker";

@Module({
  imports: [PrismaModule, EmbeddingModule],
  providers: [IngestionQueueService, DocumentIngestionService, IngestionWorker],
  exports: [IngestionQueueService, DocumentIngestionService],
})
export class IngestionModule {}
