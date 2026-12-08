import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TicketOrder } from './entities/ticket-order.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([TicketOrder])],
  exports: [TypeOrmModule],
})
export class TicketOrdersModule {}
