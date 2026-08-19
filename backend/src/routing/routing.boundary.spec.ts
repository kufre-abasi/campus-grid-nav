/**
 * Boundary-free routing tests.
 *
 * The campus grid is purely an admin organisation overlay. Routing must work
 * regardless of whether the origin and/or destination fall inside any grid
 * square — including fully off-campus coordinates, antimeridian crossings,
 * and equal-point degenerate routes.
 */
import { RoutingService } from './routing.service';
import { RouteProfile } from '@prisma/client';

// Fake redis: always misses, never throws.
const fakeRedis = {
  get: jest.fn().mockResolvedValue(null),
  set: jest.fn().mockResolvedValue(undefined),
};

// Fake prisma: capture analytics writes without touching a DB.
const fakePrisma = {
  route: { create: jest.fn().mockResolvedValue({}) },
};

// Force the OSRM fetch to fail so we exercise the deterministic fallback path.
beforeAll(() => {
  // @ts-expect-error – override global fetch for the suite
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 });
});

function makeService() {
  return new RoutingService(fakeRedis as any, fakePrisma as any);
}

describe('RoutingService — boundary-free routing', () => {
  it('routes between two points inside the campus grid', async () => {
    const svc = makeService();
    const r = await svc.route([5.0372, 7.9123], [5.038, 7.913], RouteProfile.foot);
    expect(r.coords.length).toBeGreaterThanOrEqual(2);
    expect(r.distanceM).toBeGreaterThan(0);
    expect(['osrm', 'fallback', 'cache']).toContain(r.source);
  });

  it('routes when the origin is fully off-grid (different continent)', async () => {
    const svc = makeService();
    const r = await svc.route([51.5074, -0.1278], [5.0372, 7.9123], RouteProfile.car);
    expect(r.distanceM).toBeGreaterThan(1_000_000); // London → Uyo ≫ 1000 km
    expect(r.coords).toEqual([
      [51.5074, -0.1278],
      [5.0372, 7.9123],
    ]);
  });

  it('routes when both endpoints are off-grid', async () => {
    const svc = makeService();
    const r = await svc.route([40.7128, -74.006], [34.0522, -118.2437], RouteProfile.car);
    expect(r.distanceM).toBeGreaterThan(3_000_000);
    expect(r.durationS).toBeGreaterThan(0);
  });

  it('handles a degenerate same-point route without throwing', async () => {
    const svc = makeService();
    const r = await svc.route([5.0372, 7.9123], [5.0372, 7.9123], RouteProfile.foot);
    expect(r.distanceM).toBe(0);
    expect(r.durationS).toBe(0);
  });

  it('handles an antimeridian-crossing route', async () => {
    const svc = makeService();
    const r = await svc.route([35.6762, 139.6503], [37.7749, -122.4194], RouteProfile.car);
    expect(r.distanceM).toBeGreaterThan(0);
    expect(Number.isFinite(r.durationS)).toBe(true);
  });

  it('respects the profile when picking fallback speed', async () => {
    const svc = makeService();
    const foot = await svc.route([0, 0], [0, 0.01], RouteProfile.foot);
    const car = await svc.route([0, 0], [0, 0.01], RouteProfile.car);
    // Same distance, car must take less time than foot in the fallback model.
    expect(car.durationS).toBeLessThan(foot.durationS);
  });
});
