import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { CommonModule } from './common/common.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { OrgsModule } from './orgs/orgs.module';
import { CampusModule } from './campus/campus.module';
import { BuildingsModule } from './buildings/buildings.module';
import { GridsModule } from './grids/grids.module';
import { GeocodingModule } from './geocoding/geocoding.module';
import { RoutingModule } from './routing/routing.module';
import { HistoryModule } from './history/history.module';
import { SavedRoutesModule } from './saved-routes/saved-routes.module';
import { ReviewsModule } from './reviews/reviews.module';
import { FeaturesModule } from './features/features.module';
import { ImportsModule } from './imports/imports.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { HealthModule } from './health/health.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 600 }]),
    PrismaModule,
    RedisModule,
    CommonModule,
    AuthModule,
    UsersModule,
    OrgsModule,
    CampusModule,
    BuildingsModule,
    GridsModule,
    GeocodingModule,
    RoutingModule,
    HistoryModule,
    SavedRoutesModule,
    ReviewsModule,
    FeaturesModule,
    ImportsModule,
    AnalyticsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
