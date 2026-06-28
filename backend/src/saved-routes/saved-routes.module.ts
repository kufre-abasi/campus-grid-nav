import { Module } from '@nestjs/common';
import { SavedRoutesController } from './saved-routes.controller';

@Module({ controllers: [SavedRoutesController] })
export class SavedRoutesModule {}
