import { BadRequestException } from '@nestjs/common';
import { ParseUlidPipe } from './parse-ulid.pipe.js';

describe('ParseUlidPipe', () => {
  const pipe = new ParseUlidPipe();

  it('passes a valid ULID through', () => {
    expect(pipe.transform('01JF3Z8Q4M2N5P6R7S8T9V0W1X')).toBe(
      '01JF3Z8Q4M2N5P6R7S8T9V0W1X',
    );
  });

  it('normalises lower case to the stored upper case', () => {
    expect(pipe.transform('01jf3z8q4m2n5p6r7s8t9v0w1x')).toBe(
      '01JF3Z8Q4M2N5P6R7S8T9V0W1X',
    );
  });

  it.each([
    ['too short', '01JF3Z8Q4M'],
    ['too long', '01JF3Z8Q4M2N5P6R7S8T9V0W1XY'],
    ['letters outside Crockford base32', '01JF3Z8Q4M2N5P6R7S8T9V0WIL'],
    ['a UUID', '3f2b9c1e-8d4a-4f6b-9a7c-2e5d8b1f0a3c'],
  ])('rejects %s with a 400', (_, value) => {
    expect(() => pipe.transform(value)).toThrow(
      new BadRequestException('id must be a 26-character ULID'),
    );
  });
});
