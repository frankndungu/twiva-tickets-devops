import { Entity, PrimaryColumn, Column, Check } from 'typeorm';

export enum EventStatus {
  DRAFT = 'draft',
  PENDING_REVIEW = 'pending_review',
  PUBLISHED = 'published',
  SOLD_OUT = 'sold_out',
  CANCELLED = 'cancelled',
}

@Entity({ name: 'events' })
@Check('"owner_user_id" >= 0')
@Check('"commerce_product_id" >= 0')
@Check('"version" >= 0')
export class Event {
  @PrimaryColumn({ type: 'char', length: 26 })
  id: string;

  @Column({ type: 'bigint' })
  owner_user_id: string;

  @Column({ type: 'bigint', nullable: true })
  twiva_owner_id: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  title: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  venue: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  city: string | null;

  @Column({ type: 'timestamp', nullable: true })
  starts_at: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  ends_at: Date | null;

  @Column({
    type: 'enum',
    enum: EventStatus,
    enumName: 'event_status_enum',
    default: EventStatus.DRAFT,
    nullable: true,
  })
  status: EventStatus | null;

  @Column({ type: 'varchar', length: 64, unique: true })
  rentgear_referral_id: string;

  @Column({ type: 'bigint', nullable: true })
  commerce_product_id: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  distribution_campaign_id: string | null;

  @Column({ type: 'integer', default: 1, nullable: true })
  version: number | null;
}
