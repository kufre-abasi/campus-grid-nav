import { Module } from '@nestjs/common';
import { GridsController } from './grids.controller';

@Module({ controllers: [GridsController] })
export class GridsModule {}
