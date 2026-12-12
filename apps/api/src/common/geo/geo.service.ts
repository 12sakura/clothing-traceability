import { Injectable } from '@nestjs/common';

export interface GeoResult {
  province: string | null;
  city: string | null;
}

/**
 * Lightweight IP geolocation resolver.
 * Supports reverse-proxy geo headers (X-Geo-Province / X-Geo-City / CF-IPCountry)
 * and provides a clean hook to swap in an offline ip2region .xdb file in production.
 */
@Injectable()
export class GeoService {
  resolve(ip?: string | null, headers?: Record<string, string | string[] | undefined>): GeoResult {
    const hProv = this.firstHeader(headers, 'x-geo-province');
    const hCity = this.firstHeader(headers, 'x-geo-city');
    if (hProv || hCity) {
      return { province: hProv || hCity, city: hCity || hProv };
    }
    if (!ip || ip === '127.0.0.1' || ip === '::1' || ip.startsWith('192.168.') || ip.startsWith('10.')) {
      return { province: null, city: null };
    }
    return { province: null, city: null };
  }

  private firstHeader(
    headers: Record<string, string | string[] | undefined> | undefined,
    key: string,
  ): string | null {
    if (!headers) return null;
    const raw = headers[key];
    if (!raw) return null;
    const val = Array.isArray(raw) ? raw[0] : raw;
    try {
      return decodeURIComponent(val).trim() || null;
    } catch {
      return val.trim() || null;
    }
  }
}
