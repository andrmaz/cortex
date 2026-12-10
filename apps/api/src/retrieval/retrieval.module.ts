import { Module } from "@nestjs/common";
import { EmbeddingModule } from "../ingestion/embedding.module";
import { PrismaModule } from "../prisma/prisma.module";
import { RetrievalService } from "./retrieval.service";

@Module({
  imports: [PrismaModule, EmbeddingModule],
  providers: [RetrievalService],
  exports: [RetrievalService],
})
export class RetrievalModule {}
