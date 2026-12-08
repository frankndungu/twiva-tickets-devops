import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { E2E_TEST_DB } from './support/test-database.js';

// The whole app over HTTP, backed by the throwaway e2e database that
// test/support/global-setup.e2e.ts creates (POSTGRES_DB is set in vitest.config.ts).
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;
let seq = 0;

const newEvent = (overrides: Record<string, unknown> = {}) => ({
  owner_user_id: 1042,
  title: 'Nairobi Jazz Nights',
  venue: 'Alliance Française, Loita Street',
  city: 'Nairobi',
  starts_at: '2027-02-14T18:00:00.000Z',
  ends_at: '2027-02-14T23:00:00.000Z',
  rentgear_referral_id: `RG-E2E-${Date.now()}-${++seq}`,
  ...overrides,
});

const errorBody = (statusCode: number, error: string) => ({
  statusCode,
  error,
  message: expect.anything(),
});

describe('Events API (e2e)', () => {
  let app: INestApplication<App>;
  let http: () => ReturnType<typeof request>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    http = () => request(app.getHttpServer());

    // Guard: never run against anything but the e2e test database.
    const [{ current_database }] = await app
      .get(DataSource)
      .query('SELECT current_database()');
    expect(current_database).toBe(E2E_TEST_DB);
  });

  afterAll(() => app.close());

  describe('POST /events', () => {
    it('201: creates a draft event and returns it', async () => {
      const body = newEvent({ distribution_campaign_id: 'CAMP-KE-001' });

      const res = await http()
        .post('/events')
        .send(body)
        .expect(201)
        .expect('Content-Type', /application\/json/);

      expect(res.body).toEqual({
        id: expect.stringMatching(ULID),
        owner_user_id: '1042',
        twiva_owner_id: null,
        title: body.title,
        venue: body.venue,
        city: 'Nairobi',
        starts_at: body.starts_at,
        ends_at: body.ends_at,
        status: 'draft',
        rentgear_referral_id: body.rentgear_referral_id,
        commerce_product_id: null,
        distribution_campaign_id: 'CAMP-KE-001',
        version: 1,
      });
    });

    it('400: lists every missing required field', async () => {
      const res = await http()
        .post('/events')
        .send({ title: 'Untitled' })
        .expect(400);

      expect(res.body).toEqual(errorBody(400, 'Bad Request'));
      const fields = (res.body.message as string[]).map((m) => m.split(' ')[0]);
      expect(new Set(fields)).toEqual(
        new Set([
          'owner_user_id',
          'venue',
          'city',
          'starts_at',
          'ends_at',
          'rentgear_referral_id',
        ]),
      );
    });

    it('400: rejects invalid values with readable messages', async () => {
      const res = await http()
        .post('/events')
        .send(
          newEvent({
            owner_user_id: -5,
            status: 'live',
            ends_at: '2027-02-14T17:00:00.000Z',
          }),
        )
        .expect(400);

      expect(res.body.message).toEqual(
        expect.arrayContaining([
          'owner_user_id must not be less than 0',
          'ends_at must be later than starts_at',
          expect.stringMatching(/^status must be one of the following values/),
        ]),
      );
    });

    it('400: rejects fields the server owns', async () => {
      const res = await http()
        .post('/events')
        .send(newEvent({ id: '01JF3Z8Q4M2N5P6R7S8T9V0W1X', version: 9 }))
        .expect(400);

      expect(res.body.message).toEqual([
        'property id should not exist',
        'property version should not exist',
      ]);
    });

    it('400: rejects a body that is not JSON', async () => {
      await http()
        .post('/events')
        .set('Content-Type', 'application/json')
        .send('{"title": ')
        .expect(400);
    });

    it('409: refuses a second event with the same rentgear_referral_id', async () => {
      const body = newEvent();
      await http().post('/events').send(body).expect(201);

      const res = await http().post('/events').send(body).expect(409);
      expect(res.body).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: `An event with rentgear_referral_id "${body.rentgear_referral_id}" already exists`,
      });
    });
  });

  describe('GET /events/:id', () => {
    it('200: returns a created event', async () => {
      const { body: created } = await http()
        .post('/events')
        .send(newEvent())
        .expect(201);

      const res = await http()
        .get(`/events/${created.id}`)
        .expect(200)
        .expect('Content-Type', /application\/json/);
      expect(res.body).toEqual(created);
    });

    it('200: accepts the id in lower case', async () => {
      const { body: created } = await http()
        .post('/events')
        .send(newEvent())
        .expect(201);

      const res = await http()
        .get(`/events/${(created.id as string).toLowerCase()}`)
        .expect(200);
      expect(res.body.id).toBe(created.id);
    });

    it('404: a well-formed id with no event', async () => {
      const res = await http()
        .get('/events/01JF3Z8Q4M2N5P6R7S8T9V0W1X')
        .expect(404);
      expect(res.body).toEqual({
        statusCode: 404,
        error: 'Not Found',
        message: 'Event 01JF3Z8Q4M2N5P6R7S8T9V0W1X not found',
      });
    });

    it('400: an id that is not a ULID', async () => {
      const res = await http().get('/events/not-an-id').expect(400);
      expect(res.body).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: 'id must be a 26-character ULID',
      });
    });
  });

  describe('GET /events', () => {
    it('200: returns an array that includes created events', async () => {
      const { body: created } = await http()
        .post('/events')
        .send(newEvent())
        .expect(201);

      const res = await http()
        .get('/events')
        .expect(200)
        .expect('Content-Type', /application\/json/);

      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body).toContainEqual(created);
    });
  });
});
