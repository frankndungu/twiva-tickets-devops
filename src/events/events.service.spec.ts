import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';
import type { CreateEventDto } from './dto/create-event.dto.js';
import { Event, EventStatus } from './entities/event.entity.js';
import { EventsService } from './events.service.js';

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

function anEvent(overrides: Partial<Event> = {}): Event {
  return {
    id: '01JEXAMPLE0000000000000000',
    owner_user_id: '1042',
    twiva_owner_id: null,
    title: 'Nairobi Jazz Nights',
    venue: 'Alliance Française',
    city: 'Nairobi',
    starts_at: new Date('2027-02-14T18:00:00.000Z'),
    ends_at: new Date('2027-02-14T23:00:00.000Z'),
    status: EventStatus.DRAFT,
    rentgear_referral_id: 'RG-2027-0001',
    commerce_product_id: null,
    distribution_campaign_id: null,
    version: 1,
    ...overrides,
  };
}

const validDto = {
  owner_user_id: 1042,
  title: 'Nairobi Jazz Nights',
  venue: 'Alliance Française',
  city: 'Nairobi',
  starts_at: '2027-02-14T18:00:00.000Z',
  ends_at: '2027-02-14T23:00:00.000Z',
  rentgear_referral_id: 'RG-2027-0001',
} satisfies CreateEventDto;

function queryFailed(code: string) {
  return new QueryFailedError(
    'INSERT ...',
    [],
    Object.assign(new Error(code), { code }),
  );
}

describe('EventsService', () => {
  let service: EventsService;
  const repo = {
    find: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn((data: Partial<Event>) => ({ ...data }) as Event),
    save: vi.fn(async (event: Event) => event),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        EventsService,
        { provide: getRepositoryToken(Event), useValue: repo },
      ],
    }).compile();
    service = moduleRef.get(EventsService);
  });

  describe('findAll', () => {
    it('returns the events ordered by start time', async () => {
      const events = [anEvent()];
      repo.find.mockResolvedValue(events);

      await expect(service.findAll()).resolves.toBe(events);
      expect(repo.find).toHaveBeenCalledWith({
        order: { starts_at: 'ASC', id: 'ASC' },
      });
    });

    it('propagates repository errors', async () => {
      repo.find.mockRejectedValue(new Error('connection lost'));
      await expect(service.findAll()).rejects.toThrow('connection lost');
    });
  });

  describe('findOne', () => {
    it('returns the event with that id', async () => {
      const event = anEvent();
      repo.findOne.mockResolvedValue(event);

      await expect(service.findOne(event.id)).resolves.toBe(event);
      expect(repo.findOne).toHaveBeenCalledWith({ where: { id: event.id } });
    });

    it('throws NotFoundException when no event has that id', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(
        service.findOne('01JNOTHERE0000000000000000'),
      ).rejects.toThrow(
        new NotFoundException('Event 01JNOTHERE0000000000000000 not found'),
      );
    });
  });

  describe('create', () => {
    it('saves a draft with a generated ULID and server-owned defaults', async () => {
      const saved = await service.create(validDto);

      expect(saved.id).toMatch(ULID);
      expect(saved).toMatchObject({
        owner_user_id: '1042',
        twiva_owner_id: null,
        status: EventStatus.DRAFT,
        commerce_product_id: null,
        distribution_campaign_id: null,
        version: 1,
        starts_at: new Date(validDto.starts_at),
        ends_at: new Date(validDto.ends_at),
      });
      expect(repo.save).toHaveBeenCalledWith(saved);
    });

    it('maps the optional fields when they are given', async () => {
      const saved = await service.create({
        ...validDto,
        twiva_owner_id: 7,
        status: EventStatus.PENDING_REVIEW,
        commerce_product_id: 900001,
        distribution_campaign_id: 'CAMP-KE-001',
      });

      expect(saved).toMatchObject({
        twiva_owner_id: '7',
        status: EventStatus.PENDING_REVIEW,
        commerce_product_id: '900001',
        distribution_campaign_id: 'CAMP-KE-001',
      });
    });

    it('gives each event its own id', async () => {
      const a = await service.create(validDto);
      const b = await service.create(validDto);
      expect(a.id).not.toBe(b.id);
    });

    it('turns a duplicate rentgear_referral_id into a ConflictException', async () => {
      repo.save.mockRejectedValueOnce(queryFailed('23505'));

      await expect(service.create(validDto)).rejects.toThrow(
        new ConflictException(
          'An event with rentgear_referral_id "RG-2027-0001" already exists',
        ),
      );
    });

    it('rethrows other database errors unchanged', async () => {
      const error = queryFailed('23514');
      repo.save.mockRejectedValueOnce(error);

      await expect(service.create(validDto)).rejects.toBe(error);
    });

    it('rethrows errors that are not database errors', async () => {
      const error = new TypeError('boom');
      repo.save.mockRejectedValueOnce(error);

      await expect(service.create(validDto)).rejects.toBe(error);
    });
  });
});
