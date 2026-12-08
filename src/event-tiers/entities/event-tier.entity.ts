import {
  Entity,
  PrimaryColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Check,
} from 'typeorm';
import { Event } from '../../events/entities/event.entity.js';

@Entity({ name: 'event_tiers' })
@Check('"capacity" >= 0')
@Check('"sold_count" >= 0')
@Check('"commerce_product_id" >= 0')
export class EventTier {
  @PrimaryColumn({ type: 'char', length: 26 })
  id: string;

  @Column({ type: 'char', length: 26, nullable: true })
  event_id: string | null;

  @ManyToOne(() => Event, { nullable: true })
  @JoinColumn({ name: 'event_id', referencedColumnName: 'id' })
  event: Event | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  name: string | null;

  @Column({ type: 'boolean', default: false, nullable: true })
  is_free: boolean | null;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    nullable: true,
  })
  price: string | null;

  @Column({ type: 'char', length: 3, default: 'KES', nullable: true })
  currency: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  tax_code: string | null;

  @Column({ type: 'integer', nullable: true })
  capacity: number | null;

  @Column({ type: 'integer', default: 0, nullable: true })
  sold_count: number | null;

  @Column({ type: 'timestamp', nullable: true })
  sale_starts_at: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  sale_ends_at: Date | null;

  @Column({ type: 'bigint', nullable: true })
  commerce_product_id: string | null;
}
