import { Module } from '@nestjs/common';
import { CampusController } from './campus.controller';

@Module({ controllers: [CampusController] })
export class CampusModule {}
