import { Entity, PrimaryColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { Event } from '../../events/entities/event.entity.js';

export enum TicketOrderStatus {
  PENDING = 'pending',
  PAID = 'paid',
  FAILED = 'failed',
  REFUNDED = 'refunded',
  MISMATCHED = 'mismatched',
}

@Entity({ name: 'ticket_orders' })
export class TicketOrder {
  @PrimaryColumn({ type: 'char', length: 26 })
  id: string;

  @Column({ type: 'char', length: 26, nullable: true })
  event_id: string | null;

  @ManyToOne(() => Event, { nullable: true })
  @JoinColumn({ name: 'event_id', referencedColumnName: 'id' })
  event: Event | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  buyer_name: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  buyer_email: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  buyer_phone: string | null;

  @Column({ type: 'boolean', default: false, nullable: true })
  whatsapp_opt_in: boolean | null;

  @Column({ type: 'bigint', nullable: true })
  twiva_creator_id: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  referral_code: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  campaign_id: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  placement_id: string | null;

  @Column({ type: 'char', length: 36, nullable: true })
  impression_id: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  gross_amount: string | null;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    nullable: true,
  })
  discount_amount: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  net_paid_amount: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  organizer_proceeds: string | null;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    nullable: true,
  })
  creator_commission: string | null;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    nullable: true,
  })
  platform_fee: string | null;

  @Column({ type: 'varchar', length: 12, unique: true, nullable: true })
  twiva_pay_reference: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  provider_reference: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  digitax_doc_id: string | null;

  @Column({
    type: 'enum',
    enum: TicketOrderStatus,
    enumName: 'ticket_order_status_enum',
    default: TicketOrderStatus.PENDING,
    nullable: true,
  })
  status: TicketOrderStatus | null;
}
