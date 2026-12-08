import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEventDto } from './create-event.dto.js';

const valid = {
  owner_user_id: 1042,
  title: 'Nairobi Jazz Nights',
  venue: 'Alliance Française',
  city: 'Nairobi',
  starts_at: '2027-02-14T18:00:00.000Z',
  ends_at: '2027-02-14T23:00:00.000Z',
  rentgear_referral_id: 'RG-2027-0001',
};

// Same options as the global ValidationPipe in AppModule.
async function errorsFor(body: Record<string, unknown>) {
  const errors = await validate(plainToInstance(CreateEventDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return Object.fromEntries(
    errors.map((e) => [e.property, Object.keys(e.constraints ?? {})]),
  );
}

describe('CreateEventDto', () => {
  it('accepts a minimal valid event', async () => {
    expect(await errorsFor(valid)).toEqual({});
  });

  it('accepts every optional field', async () => {
    expect(
      await errorsFor({
        ...valid,
        twiva_owner_id: 7,
        status: 'pending_review',
        commerce_product_id: 900001,
        distribution_campaign_id: 'CAMP-KE-001',
      }),
    ).toEqual({});
  });

  it('requires the fields the schema and the API need', async () => {
    expect(Object.keys(await errorsFor({})).sort()).toEqual([
      'city',
      'ends_at',
      'owner_user_id',
      'rentgear_referral_id',
      'starts_at',
      'title',
      'venue',
    ]);
  });

  it('rejects ids the bigint CHECK (>= 0) constraints would refuse', async () => {
    const errors = await errorsFor({
      ...valid,
      owner_user_id: -1,
      twiva_owner_id: 1.5,
      commerce_product_id: Number.MAX_SAFE_INTEGER + 2,
    });
    expect(errors).toEqual({
      owner_user_id: ['min'],
      twiva_owner_id: ['isInt'],
      commerce_product_id: ['max'],
    });
  });

  it('rejects null for optional fields instead of skipping their rules', async () => {
    const errors = await errorsFor({
      ...valid,
      twiva_owner_id: null,
      status: null,
      distribution_campaign_id: null,
    });
    expect(Object.keys(errors).sort()).toEqual([
      'distribution_campaign_id',
      'status',
      'twiva_owner_id',
    ]);
  });

  it('enforces the column lengths', async () => {
    const errors = await errorsFor({
      ...valid,
      title: 'x'.repeat(256),
      city: 'x'.repeat(101),
      rentgear_referral_id: 'x'.repeat(65),
    });
    expect(errors).toEqual({
      title: ['maxLength'],
      city: ['maxLength'],
      rentgear_referral_id: ['matches'],
    });
  });

  it('rejects blank text and an unknown status', async () => {
    const errors = await errorsFor({ ...valid, venue: '', status: 'live' });
    expect(errors).toEqual({ venue: ['isNotEmpty'], status: ['isEnum'] });
  });

  it('rejects referral ids with characters outside [A-Za-z0-9_-]', async () => {
    expect(
      await errorsFor({ ...valid, rentgear_referral_id: 'RG 2027/1' }),
    ).toEqual({ rentgear_referral_id: ['matches'] });
  });

  it('rejects dates that are not ISO-8601', async () => {
    expect(await errorsFor({ ...valid, starts_at: '14/02/2027' })).toEqual({
      starts_at: ['isIso8601'],
    });
  });

  it('requires ends_at to be later than starts_at', async () => {
    for (const ends_at of ['2027-02-14T17:00:00.000Z', valid.starts_at]) {
      expect(await errorsFor({ ...valid, ends_at })).toEqual({
        ends_at: ['isAfter'],
      });
    }
  });

  it('explains the ordering rule in the error message', async () => {
    const [error] = await validate(
      plainToInstance(CreateEventDto, {
        ...valid,
        ends_at: '2027-02-14T17:00:00.000Z',
      }),
    );
    expect(error.constraints).toEqual({
      isAfter: 'ends_at must be later than starts_at',
    });
  });

  it('rejects fields the client may not set', async () => {
    const errors = await errorsFor({ ...valid, id: 'x', version: 9 });
    expect(errors).toEqual({
      id: ['whitelistValidation'],
      version: ['whitelistValidation'],
    });
  });
});
