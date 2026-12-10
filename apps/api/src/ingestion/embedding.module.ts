import { Module } from "@nestjs/common";
import {
  createEmbeddingProviderFromEnv,
  EMBEDDING_PROVIDER,
} from "./embedding.provider";

@Module({
  providers: [
    {
      provide: EMBEDDING_PROVIDER,
      useFactory: () => createEmbeddingProviderFromEnv(),
    },
  ],
  exports: [EMBEDDING_PROVIDER],
})
export class EmbeddingModule {}
