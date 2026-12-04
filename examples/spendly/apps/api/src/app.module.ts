import { Module } from "@nestjs/common";
import { HealthController } from "./health/health.controller";
import { AuthModule } from "./auth/auth.module";
import { RecordsModule } from "./expenses/records.module";
import { DocumentsModule } from "./documents/documents.module";

@Module({
  imports: [DocumentsModule, RecordsModule, AuthModule],
  controllers: [HealthController],
})
export class AppModule {}
