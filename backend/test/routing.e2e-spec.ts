import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe, ExecutionContext } from '@nestjs/common';
import request from 'supertest';
import { RoutingModule } from '../src/routing/routing.module';
import { RedisModule } from '../src/redis/redis.module';
import { RedisService } from '../src/redis/redis.service';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';

/**
 * End-to-end routing coverage. The OSRM call is intercepted with a global
 * fetch stub so the test is hermetic and runs offline. Redis + Prisma are
 * replaced with in-memory fakes to keep the suite boundary-free.
 */
describe('Routing (e2e)', () => {
  let app: INestApplication;
  const cache = new Map<string, unknown>();
  const writes: unknown[] = [];

  const fakeRedis = {
    get: async <T>(k: string) => (cache.get(k) as T) ?? null,
    set: async (k: string, v: unknown) => {
      cache.set(k, v);
    },
  };
  const fakePrisma = {
    route: {
      create: async ({ data }: { data: unknown }) => {
        writes.push(data);
        return data;
      },
    },
  };

  beforeAll(async () => {
    // Stub OSRM
    (global as unknown as { fetch: typeof fetch }).fetch = (async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        routes: [
          {
            distance: 123,
            duration: 90,
            geometry: {
              coordinates: [
                [7.9, 5.03],
                [7.91, 5.04],
              ],
            },
            legs: [
              {
                steps: [
                  {
                    maneuver: { type: 'depart', modifier: 'north' },
                    name: 'Main',
                    distance: 50,
                    duration: 40,
                  },
                  { maneuver: { type: 'arrive' }, name: '', distance: 0, duration: 0 },
                ],
              },
            ],
          },
        ],
      }),
    })) as unknown as typeof fetch;

    const moduleRef = await Test.createTestingModule({
      imports: [RedisModule, PrismaModule, RoutingModule],
    })
      .overrideProvider(RedisService)
      .useValue(fakeRedis)
      .overrideProvider(PrismaService)
      .useValue(fakePrisma)
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { id: 'u1', email: 't@x', role: 'USER' };
          return true;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => app?.close());

  it('POST /routing/route returns a routed result from OSRM', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/routing/route')
      .send({ origin: [5.03, 7.9], destination: [5.04, 7.91], profile: 'foot' })
      .expect(201);
    expect(res.body.source).toBe('osrm');
    expect(res.body.coords.length).toBeGreaterThan(1);
    expect(res.body.steps[0].icon).toBe('depart');
  });

  it('serves the second identical request from cache', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/routing/route')
      .send({ origin: [5.03, 7.9], destination: [5.04, 7.91], profile: 'foot' })
      .expect(201);
    expect(res.body.source).toBe('cache');
  });

  it('writes analytics for each request', async () => {
    expect(writes.length).toBeGreaterThanOrEqual(2);
  });

  it('rejects invalid payloads (boundary-free input)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/routing/route')
      .send({ origin: [5.03], destination: [5.04, 7.91], profile: 'foot' })
      .expect(400);
  });

  it('accepts coordinates far outside any campus grid', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/routing/route')
      .send({ origin: [-33.9, 151.2], destination: [-33.91, 151.21], profile: 'bike' })
      .expect(201);
    expect(['osrm', 'cache']).toContain(res.body.source);
  });
});
