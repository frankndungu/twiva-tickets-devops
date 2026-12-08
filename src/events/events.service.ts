import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { ulid } from 'ulid';
import { CreateEventDto } from './dto/create-event.dto.js';
import { Event, EventStatus } from './entities/event.entity.js';

const PG_UNIQUE_VIOLATION = '23505';

@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
  ) {}

  findAll(): Promise<Event[]> {
    return this.eventRepository.find({
      order: { starts_at: 'ASC', id: 'ASC' },
    });
  }

  async findOne(id: string): Promise<Event> {
    const event = await this.eventRepository.findOne({ where: { id } });
    if (!event) {
      throw new NotFoundException(`Event ${id} not found`);
    }
    return event;
  }

  async create(dto: CreateEventDto): Promise<Event> {
    const event = this.eventRepository.create({
      id: ulid(),
      owner_user_id: String(dto.owner_user_id),
      twiva_owner_id: toBigintColumn(dto.twiva_owner_id),
      title: dto.title,
      venue: dto.venue,
      city: dto.city,
      starts_at: new Date(dto.starts_at),
      ends_at: new Date(dto.ends_at),
      status: dto.status ?? EventStatus.DRAFT,
      rentgear_referral_id: dto.rentgear_referral_id,
      commerce_product_id: toBigintColumn(dto.commerce_product_id),
      distribution_campaign_id: dto.distribution_campaign_id ?? null,
      version: 1,
    });

    try {
      return await this.eventRepository.save(event);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          `An event with rentgear_referral_id "${dto.rentgear_referral_id}" already exists`,
        );
      }
      throw error;
    }
  }
}

function toBigintColumn(value: number | undefined): string | null {
  return value === undefined ? null : String(value);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code === PG_UNIQUE_VIOLATION
  );
}
