import { Entity, PrimaryColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { Event } from '../../events/entities/event.entity.js';

@Entity({ name: 'event_tiers' })
export class EventTier {
  @PrimaryColumn({ type: 'char', length: 26 })
  id: string;

  @Column({ type: 'char', length: 26 })
  event_id: string;

  @ManyToOne(() => Event)
  @JoinColumn({ name: 'event_id', referencedColumnName: 'id' })
  event: Event;

  @Column({ type: 'varchar', length: 120, nullable: true })
  name: string | null;

  @Column({ type: 'boolean', default: false })
  is_free: boolean;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  price: string;

  @Column({ type: 'char', length: 3, default: 'KES' })
  currency: string;

  @Column({ type: 'varchar', length: 32, nullable: true })
  tax_code: string | null;

  @Column({ type: 'integer', nullable: true })
  capacity: number | null;

  @Column({ type: 'integer', default: 0 })
  sold_count: number;

  @Column({ type: 'timestamp', nullable: true })
  sale_starts_at: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  sale_ends_at: Date | null;

  @Column({ type: 'bigint', nullable: true })
  commerce_product_id: string | null;
}
