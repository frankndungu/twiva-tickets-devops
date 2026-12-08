import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LedgerEntry } from './entities/ledger-entry.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([LedgerEntry])],
  exports: [TypeOrmModule],
})
export class LedgerEntriesModule {}
