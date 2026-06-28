/**
 * Seed script. Mirrors src/lib/campus-data.ts on the frontend so the API
 * serves the same demo campus until real data is imported.
 *
 * Run: npm run seed
 */
import { PrismaClient } from '@prisma/client';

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

async function main() {
  const campus = await prisma.campus.upsert({
    where: { id: 'demo-campus' },
    update: {},
    create: {
      id: 'demo-campus',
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
        update: {},
        create: {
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
  console.log('Seeded campus + 100 grids');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
