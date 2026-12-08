import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError, type DataSource, type Repository } from 'typeorm';
import type { CreateEventDto } from '../../src/events/dto/create-event.dto.js';
import { Event, EventStatus } from '../../src/events/entities/event.entity.js';
import { EventsModule } from '../../src/events/events.module.js';
import { EventsService } from '../../src/events/events.service.js';
import {
  INTEGRATION_TEST_DB,
  testDataSourceOptions,
} from '../support/test-database.js';

// EventsService + TypeORM against a real, freshly migrated Postgres database
// (see test/support/global-setup.integration.ts). Each test uses its own
// rentgear_referral_id, so no test depends on rows left by another.
let seq = 0;
const referral = () => `RG-INT-${Date.now()}-${++seq}`;

const dto = (overrides: Partial<CreateEventDto> = {}): CreateEventDto => ({
  owner_user_id: 1042,
  title: 'Nairobi Jazz Nights',
  venue: 'Alliance Française',
  city: 'Nairobi',
  starts_at: '2027-02-14T18:00:00.000Z',
  ends_at: '2027-02-14T23:00:00.000Z',
  rentgear_referral_id: referral(),
  ...overrides,
});

function driverCode(error: unknown): string | undefined {
  return error instanceof QueryFailedError
    ? (error.driverError as { code?: string }).code
    : undefined;
}

describe('Events persistence (integration)', () => {
  let moduleRef: TestingModule;
  let service: EventsService;
  let repo: Repository<Event>;
  let db: DataSource;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          ...testDataSourceOptions(INTEGRATION_TEST_DB),
          autoLoadEntities: true,
        }),
        EventsModule,
      ],
    }).compile();
    service = moduleRef.get(EventsService);
    repo = moduleRef.get(getRepositoryToken(Event));
    db = repo.manager.connection;
  });

  afterAll(() => moduleRef.close());

  it('is connected to the isolated test database', async () => {
    const [{ current_database }] = await db.query('SELECT current_database()');
    expect(current_database).toBe(INTEGRATION_TEST_DB);
  });

  describe('creating and reading events', () => {
    it('persists a created event so that a raw SELECT sees it', async () => {
      const created = await service.create(
        dto({ twiva_owner_id: 7, commerce_product_id: 900001 }),
      );

      const [row] = await db.query('SELECT * FROM events WHERE id = $1', [
        created.id,
      ]);
      expect(row).toMatchObject({
        id: created.id,
        owner_user_id: '1042',
        twiva_owner_id: '7',
        title: 'Nairobi Jazz Nights',
        status: 'draft',
        commerce_product_id: '900001',
        distribution_campaign_id: null,
        version: 1,
      });
    });

    it('reads back what it wrote, timestamps included', async () => {
      const created = await service.create(dto());
      const found = await service.findOne(created.id);

      expect(found).toEqual(created);
      expect(found.starts_at?.toISOString()).toBe('2027-02-14T18:00:00.000Z');
    });

    it('lists created events in start-time order', async () => {
      const later = await service.create(
        dto({
          starts_at: '2030-06-01T10:00:00Z',
          ends_at: '2030-06-01T12:00:00Z',
        }),
      );
      const earlier = await service.create(
        dto({
          starts_at: '2030-05-01T10:00:00Z',
          ends_at: '2030-05-01T12:00:00Z',
        }),
      );

      const ids = (await service.findAll()).map((e) => e.id);
      expect(ids.indexOf(earlier.id)).toBeLessThan(ids.indexOf(later.id));
    });

    it('throws NotFoundException for an id with no row', async () => {
      await expect(
        service.findOne('01JNOTHERE0000000000000000'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('database constraints', () => {
    it('UNIQUE(rentgear_referral_id) surfaces as a ConflictException', async () => {
      const body = dto();
      await service.create(body);

      await expect(service.create(body)).rejects.toBeInstanceOf(
        ConflictException,
      );
      const [{ count }] = await db.query(
        'SELECT count(*)::int AS count FROM events WHERE rentgear_referral_id = $1',
        [body.rentgear_referral_id],
      );
      expect(count).toBe(1);
    });

    it('CHECK (owner_user_id >= 0) is enforced and rethrown as-is by the service', async () => {
      // Bypasses DTO validation on purpose: the database is the last line.
      const error = await service
        .create(dto({ owner_user_id: -1 }))
        .catch((e: unknown) => e);
      expect(driverCode(error)).toBe('23514');
    });

    it('NOT NULL rentgear_referral_id is enforced', async () => {
      const error = await repo
        .insert({ id: '01JNULLREF0000000000000000', owner_user_id: '1' })
        .catch((e: unknown) => e);
      expect(driverCode(error)).toBe('23502');
    });

    it('status only accepts event_status_enum values', async () => {
      const error = await db
        .query(
          `INSERT INTO events (id, owner_user_id, rentgear_referral_id, status)
           VALUES ($1, 1, $2, 'live')`,
          ['01JBADSTATUS00000000000000', referral()],
        )
        .catch((e: unknown) => e);
      expect(driverCode(error)).toBe('22P02');
    });

    it('applies the column defaults (status draft, version 1)', async () => {
      const id = '01JDEFAULTS000000000000000';
      await db.query(
        `INSERT INTO events (id, owner_user_id, rentgear_referral_id)
         VALUES ($1, 1, $2)`,
        [id, referral()],
      );
      await expect(repo.findOneByOrFail({ id })).resolves.toMatchObject({
        status: EventStatus.DRAFT,
        version: 1,
      });
    });
  });
});
