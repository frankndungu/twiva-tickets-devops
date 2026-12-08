import { Entity, PrimaryGeneratedColumn, Column, Check } from 'typeorm';

export enum LedgerBucket {
  PENDING = 'pending',
  RELEASED = 'released',
  RESERVED = 'reserved',
  HELD = 'held',
}

export enum LedgerEntryType {
  SALE_CREDIT = 'sale_credit',
  FEE = 'fee',
  CREATOR_COMMISSION = 'creator_commission',
  REFUND_DEBIT = 'refund_debit',
  PAYOUT_RESERVE = 'payout_reserve',
}

@Entity({ name: 'ledger_entries' })
@Check('"owner_user_id" >= 0')
export class LedgerEntry {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({ type: 'bigint' })
  owner_user_id: string;

  @Column({ type: 'char', length: 36 })
  wallet_uuid: string;

  @Column({ type: 'char', length: 26, nullable: true })
  event_id: string | null;

  @Column({ type: 'char', length: 26, nullable: true })
  order_id: string | null;

  @Column({
    type: 'enum',
    enum: LedgerBucket,
    enumName: 'ledger_bucket_enum',
  })
  bucket: LedgerBucket;

  @Column({
    type: 'enum',
    enum: LedgerEntryType,
    enumName: 'ledger_entry_type_enum',
    nullable: true,
  })
  entry_type: LedgerEntryType | null;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  amount: string;

  @Column({ type: 'char', length: 3, default: 'KES', nullable: true })
  currency: string | null;

  @Column({ type: 'varchar', length: 128, unique: true })
  idempotency_key: string;
}
