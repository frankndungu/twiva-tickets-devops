import { Entity, PrimaryColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { TicketOrder } from '../../ticket-orders/entities/ticket-order.entity.js';
import { Event } from '../../events/entities/event.entity.js';
import { EventTier } from '../../event-tiers/entities/event-tier.entity.js';

export enum TicketStatus {
  VALID = 'valid',
  ADMITTED = 'admitted',
  INVALIDATED = 'invalidated',
  REFUNDED = 'refunded',
}

@Entity({ name: 'tickets' })
export class Ticket {
  @PrimaryColumn({ type: 'char', length: 26 })
  id: string;

  @Column({ type: 'char', length: 26, nullable: true })
  order_id: string | null;

  @ManyToOne(() => TicketOrder, { nullable: true })
  @JoinColumn({ name: 'order_id', referencedColumnName: 'id' })
  order: TicketOrder | null;

  @Column({ type: 'char', length: 26, nullable: true })
  event_id: string | null;

  @ManyToOne(() => Event, { nullable: true })
  @JoinColumn({ name: 'event_id', referencedColumnName: 'id' })
  event: Event | null;

  @Column({ type: 'char', length: 26, nullable: true })
  tier_id: string | null;

  @ManyToOne(() => EventTier, { nullable: true })
  @JoinColumn({ name: 'tier_id', referencedColumnName: 'id' })
  tier: EventTier | null;

  @Column({ type: 'varchar', length: 128, unique: true })
  qr_token: string;

  @Column({
    type: 'enum',
    enum: TicketStatus,
    enumName: 'ticket_status_enum',
    default: TicketStatus.VALID,
    nullable: true,
  })
  status: TicketStatus | null;

  @Column({ type: 'timestamp', nullable: true })
  admitted_at: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  gate_lane_id: string | null;
}
