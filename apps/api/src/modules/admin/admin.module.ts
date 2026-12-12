import { Module } from '@nestjs/common';
import { DashboardController } from './dashboard.controller';
import { CatalogController } from './catalog.controller';
import { CodesController } from './codes.controller';
import { OperationsController } from './operations.controller';

@Module({
  controllers: [DashboardController, CatalogController, CodesController, OperationsController],
})
export class AdminModule {}
