import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventTier } from './entities/event-tier.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([EventTier])],
  exports: [TypeOrmModule],
})
export class EventTiersModule {}
