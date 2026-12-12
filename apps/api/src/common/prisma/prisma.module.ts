import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { AuditService } from '../audit/audit.service';
import { GeoService } from '../geo/geo.service';

@Global()
@Module({
  providers: [PrismaService, AuditService, GeoService],
  exports: [PrismaService, AuditService, GeoService],
})
export class CommonModule {}
