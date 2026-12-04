import { Module } from "@nestjs/common";
import { HealthController } from "./health/health.controller";
import { AuthModule } from "./auth/auth.module";
import { RecordsModule } from "./expenses/records.module";

@Module({
  imports: [RecordsModule, AuthModule],
  controllers: [HealthController],
})
export class AppModule {}
