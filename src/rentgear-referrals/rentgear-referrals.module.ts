import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RentgearReferral } from './entities/rentgear-referral.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([RentgearReferral])],
  exports: [TypeOrmModule],
})
export class RentgearReferralsModule {}
