/**
 * Seed script. Creates the demo campus + grids, plus a set of
 * hardcoded demo accounts (owner / admin / editor / viewer) all mapped
 * into a single "Demo Workspace" org so the frontend has something to log
 * into out of the box.
 *
 * Run: npm run seed
 */
import { OrgRole, PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

const CENTER_LAT = 6.6745;
const CENTER_LNG = 3.1602;
const ROWS = 10;
const COLS = 10;
const SIZE_M = 50;

const M_PER_DEG_LAT = 111_320;
function mPerDegLng(lat: number) {
  return 111_320 * Math.cos((lat * Math.PI) / 180);
}

/** Hardcoded demo accounts — safe to display on the login page. */
export const DEMO_ACCOUNTS: {
  email: string;
  password: string;
  displayName: string;
  role: Role;
  orgRole: OrgRole;
}[] = [
  {
    email: 'owner@geogrid.local',
    password: 'owner123',
    displayName: 'Demo Owner',
    role: Role.ADMIN,
    orgRole: OrgRole.OWNER,
  },
  {
    email: 'admin@geogrid.local',
    password: 'admin123',
    displayName: 'Demo Admin',
    role: Role.ADMIN,
    orgRole: OrgRole.ADMIN,
  },
  {
    email: 'editor@geogrid.local',
    password: 'editor123',
    displayName: 'Demo Editor',
    role: Role.EDITOR,
    orgRole: OrgRole.EDITOR,
  },
  {
    email: 'viewer@geogrid.local',
    password: 'viewer123',
    displayName: 'Demo Viewer',
    role: Role.USER,
    orgRole: OrgRole.VIEWER,
  },
];

async function main() {
  // 1. Demo org (idempotent).
  const org = await prisma.organization.upsert({
    where: { slug: 'demo-workspace' },
    update: {},
    create: { name: 'Demo Workspace', slug: 'demo-workspace' },
  });

  // 2. Demo accounts + memberships.
  for (const a of DEMO_ACCOUNTS) {
    const passwordHash = await bcrypt.hash(a.password, 12);
    const user = await prisma.user.upsert({
      where: { email: a.email },
      update: { passwordHash, displayName: a.displayName, role: a.role },
      create: { email: a.email, passwordHash, displayName: a.displayName, role: a.role },
    });
    await prisma.membership.upsert({
      where: { orgId_userId: { orgId: org.id, userId: user.id } },
      update: { role: a.orgRole },
      create: { orgId: org.id, userId: user.id, role: a.orgRole },
    });
  }

  // 3. Demo campus + 10x10 grid, scoped to the demo org.
  const campus = await prisma.campus.upsert({
    where: { id: 'demo-campus' },
    update: { orgId: org.id },
    create: {
      id: 'demo-campus',
      orgId: org.id,
      name: 'Demo Campus',
      centerLat: CENTER_LAT,
      centerLng: CENTER_LNG,
      gridRows: ROWS,
      gridCols: COLS,
      gridSizeM: SIZE_M,
    },
  });

  const dLat = SIZE_M / M_PER_DEG_LAT;
  const dLng = SIZE_M / mPerDegLng(CENTER_LAT);
  const startLat = CENTER_LAT - (ROWS / 2) * dLat;
  const startLng = CENTER_LNG - (COLS / 2) * dLng;

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const geocode = `SQ${r * COLS + c + 1}`;
      await prisma.grid.upsert({
        where: { campusId_geocode: { campusId: campus.id, geocode } },
        update: { orgId: org.id },
        create: {
          orgId: org.id,
          campusId: campus.id,
          geocode,
          row: r,
          col: c,
          centerLat: startLat + (r + 0.5) * dLat,
          centerLng: startLng + (c + 0.5) * dLng,
        },
      });
    }
  }
  console.log('Seeded demo org, 4 demo accounts, campus + 100 grids');
  console.log('Login with:');
  for (const a of DEMO_ACCOUNTS)
    console.log(`  ${a.orgRole.padEnd(6)} · ${a.email} / ${a.password}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
