import { Entity, PrimaryColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { Event } from '../../events/entities/event.entity.js';

export enum RentgearReferralStatus {
  INITIATED = 'initiated',
  DRAFT = 'draft',
  PAID_INSURED = 'paid_insured',
  CANCELLED = 'cancelled',
}

@Entity({ name: 'rentgear_referrals' })
export class RentgearReferral {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  referral_id: string;

  @Column({ type: 'char', length: 26, nullable: true })
  event_id: string | null;

  @ManyToOne(() => Event, { nullable: true })
  @JoinColumn({ name: 'event_id', referencedColumnName: 'id' })
  event: Event | null;

  @Column({ type: 'char', length: 26, nullable: true })
  booking_id: string | null;

  @Column({
    type: 'enum',
    enum: RentgearReferralStatus,
    enumName: 'rentgear_referral_status_enum',
    default: RentgearReferralStatus.INITIATED,
    nullable: true,
  })
  status: RentgearReferralStatus | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  insurance_status: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  policy_ref: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  amount: string | null;

  @Column({ type: 'varchar', length: 12, nullable: true })
  twiva_pay_reference: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  provider_reference: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  manage_booking_url: string | null;
}
