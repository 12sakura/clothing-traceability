import { unavailable } from '../../common/auth/brand-accounts';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import * as crypto from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';

@ApiTags('Open API v1')
@ApiHeader({ name: 'X-API-Key', required: true })
@Controller('open/v1')
export class OpenController {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveBrand(apiKey?: string) {
    if (!apiKey) throw new UnauthorizedException('缺少 X-API-Key 请求头');
    const keyHash = crypto.createHash('sha256').update(apiKey.trim()).digest('hex');
    const rec = await this.prisma.apiKey.findUnique({
      where: { keyHash },
      include: { brand: true },
    });
    if (!rec || !rec.isActive || unavailable(rec.brand)) {
      throw new UnauthorizedException('API Key 无效或已停用');
    }
    await this.prisma.apiKey.update({ where: { id: rec.id }, data: { lastUsedAt: new Date() } });
    return rec.brand;
  }

  @Get('products')
  async listProducts(@Headers('x-api-key') apiKey?: string) {
    const brand = await this.resolveBrand(apiKey);
    return this.prisma.product.findMany({ where: { brandId: brand.id } });
  }

  @Post('batches/process')
  async pushProcess(
    @Headers('x-api-key') apiKey: string | undefined,
    @Body() body: { batchCode: string; stage: string; at?: string; location?: string; operator?: string; note?: string },
  ) {
    const brand = await this.resolveBrand(apiKey);
    const batch = await this.prisma.batch.findFirst({
      where: { brandId: brand.id, code: String(body.batchCode || '').trim().toUpperCase() },
    });
    if (!batch) throw new BadRequestException('批次号不存在');
    return this.prisma.processStep.create({
      data: {
        batchId: batch.id,
        stage: String(body.stage || '').trim(),
        at: body.at ? new Date(body.at) : new Date(),
        location: body.location || null,
        operator: body.operator || null,
        note: body.note || null,
      },
    });
  }
}
