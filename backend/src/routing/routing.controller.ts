import { Body, Controller, Post } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { RouteProfile } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { RoutingService } from './routing.service';
import { CurrentUser, AuthUser } from '../common/current-user.decorator';

class RouteDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(2)
  @IsNumber({}, { each: true })
  @Type(() => Number)
  origin!: [number, number];

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(2)
  @IsNumber({}, { each: true })
  @Type(() => Number)
  destination!: [number, number];

  @IsEnum(RouteProfile) profile!: RouteProfile;
  @IsOptional() @IsString() destBuildingId?: string;
}

@Controller('routing')
@ApiBearerAuth()
export class RoutingController {
  constructor(private readonly routing: RoutingService) {}

  @Post('route')
  route(@Body() dto: RouteDto, @CurrentUser() user?: AuthUser) {
    return this.routing.route(
      dto.origin,
      dto.destination,
      dto.profile,
      user?.id,
      dto.destBuildingId,
    );
  }
}
