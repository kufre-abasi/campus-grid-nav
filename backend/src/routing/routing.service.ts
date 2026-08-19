import { Injectable, Logger } from '@nestjs/common';
import { RouteProfile } from '@prisma/client';
import { RedisService } from '../redis/redis.service';
import { PrismaService } from '../prisma/prisma.service';
import { Step, haversine, humanizeStep } from './step-humanizer';

export interface RouteResult {
  coords: [number, number][];
  distanceM: number;
  durationS: number;
  steps: Step[];
  source: 'osrm' | 'fallback' | 'cache';
  profile: RouteProfile;
}

@Injectable()
export class RoutingService {
  private readonly logger = new Logger(RoutingService.name);

  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
  ) {}

  private cacheKey(from: [number, number], to: [number, number], profile: RouteProfile) {
    const round = (n: number) => n.toFixed(5);
    return `route:${profile}:${round(from[0])},${round(from[1])}:${round(to[0])},${round(to[1])}`;
  }

  /** Resolve a route with Redis caching and OSRM fallback. */
  async route(
    from: [number, number],
    to: [number, number],
    profile: RouteProfile,
    userId?: string,
    destBuildingId?: string,
  ): Promise<RouteResult> {
    const key = this.cacheKey(from, to, profile);
    const cached = await this.redis.get<RouteResult>(key).catch(() => null);
    if (cached) {
      this.recordAnalytics(userId, destBuildingId, from, to, { ...cached, source: 'cache' });
      return { ...cached, source: 'cache' };
    }

    const fresh = await this.fetchOsrm(from, to, profile);
    const ttl = parseInt(process.env.ROUTE_CACHE_TTL_SECONDS ?? '60', 10);
    await this.redis.set(key, fresh, ttl).catch(() => undefined);
    this.recordAnalytics(userId, destBuildingId, from, to, fresh);
    return fresh;
  }

  private async fetchOsrm(
    from: [number, number],
    to: [number, number],
    profile: RouteProfile,
  ): Promise<RouteResult> {
    const base = process.env.OSRM_BASE_URL ?? 'https://router.project-osrm.org';
    const url =
      `${base}/route/v1/${profile}/${from[1]},${from[0]};${to[1]},${to[0]}` +
      `?overview=full&geometries=geojson&steps=true`;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`OSRM ${res.status}`);
      const data = await res.json();
      const r = data.routes?.[0];
      if (!r) throw new Error('no route');
      const coords: [number, number][] = r.geometry.coordinates.map(
        (c: [number, number]) => [c[1], c[0]] as [number, number],
      );
      const steps: Step[] = (r.legs?.[0]?.steps ?? []).map(humanizeStep);
      return {
        coords,
        distanceM: r.distance,
        durationS: r.duration,
        steps,
        source: 'osrm',
        profile,
      };
    } catch (err) {
      this.logger.warn(`OSRM failure, falling back: ${(err as Error).message}`);
      const d = haversine(from, to);
      const speed = profile === 'car' ? 11.1 : profile === 'bike' ? 4.2 : 1.25;
      return {
        coords: [from, to],
        distanceM: d,
        durationS: d / speed,
        steps: [
          {
            instruction: 'Head toward destination',
            distance: d,
            duration: d / speed,
            icon: 'depart',
          },
          { instruction: 'Arrive at destination', distance: 0, duration: 0, icon: 'arrive' },
        ],
        source: 'fallback',
        profile,
      };
    }
  }

  /** Fire-and-forget analytics write so the response stays fast. */
  private recordAnalytics(
    userId: string | undefined,
    destBuildingId: string | undefined,
    from: [number, number],
    to: [number, number],
    r: RouteResult,
  ) {
    this.prisma.route
      .create({
        data: {
          userId: userId ?? null,
          destBuildingId: destBuildingId ?? null,
          originLat: from[0],
          originLng: from[1],
          destLat: to[0],
          destLng: to[1],
          profile: r.profile,
          distanceM: r.distanceM,
          durationS: r.durationS,
          polyline: r.coords as unknown as object,
          source: r.source,
        },
      })
      .catch((e) => this.logger.warn(`route analytics write failed: ${e.message}`));
  }
}
