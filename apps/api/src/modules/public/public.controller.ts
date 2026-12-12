import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsArray, IsNumber, IsOptional, IsString } from 'class-validator';
import { PublicService } from './public.service';
import { extractClientIp } from '../../common/auth/auth.decorators';

class SubmitAppealDto {
  @IsString()
  code: string;

  @IsString()
  type: string;

  @IsString()
  contact: string;

  @IsString()
  message: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  images?: string[];
}

class SubmitApplicationDto {
  @IsString()
  brandName: string;

  @IsOptional()
  @IsString()
  englishName?: string;

  @IsString()
  desiredSlug: string;

  @IsString()
  desiredPrefix: string;

  @IsString()
  contactName: string;

  @IsString()
  contactPhone: string;

  @IsOptional()
  @IsString()
  contactEmail?: string;

  @IsOptional()
  @IsString()
  licenseUrl?: string;

  @IsOptional()
  @IsString()
  trademarkUrl?: string;

  @IsOptional()
  @IsString()
  intro?: string;
}

class GeoPatchDto {
  @IsNumber()
  lat: number;

  @IsNumber()
  lng: number;
}

@ApiTags('Public')
@Controller('public')
export class PublicController {
  constructor(private readonly pub: PublicService) {}

  @Get('site')
  getSite() {
    return this.pub.getPlatformSite();
  }

  @Get('brands/:slug')
  getBrand(@Param('slug') slug: string) {
    return this.pub.getBrandPage(slug);
  }

  @Get('verify/:code')
  verify(
    @Param('code') code: string,
    @Query('pin') pin: string | undefined,
    @Query('lat') lat: string | undefined,
    @Query('lng') lng: string | undefined,
    @Req() req: any,
  ) {
    return this.pub.verifyCode(code, {
      pin,
      ip: extractClientIp(req),
      ua: req.headers?.['user-agent'],
      lat: lat ? Number(lat) : undefined,
      lng: lng ? Number(lng) : undefined,
      headers: req.headers,
    });
  }

  @Patch('scans/:id/geo')
  patchGeo(@Param('id') id: string, @Body() dto: GeoPatchDto) {
    return this.pub.updateScanGeo(id, dto.lat, dto.lng);
  }

  @Post('appeals')
  submitAppeal(@Body() dto: SubmitAppealDto) {
    return this.pub.submitAppeal(dto);
  }

  @Post('brand-applications')
  submitApplication(@Body() dto: SubmitApplicationDto) {
    return this.pub.submitBrandApplication(dto);
  }
}
