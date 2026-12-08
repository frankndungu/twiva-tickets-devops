import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

// Crockford base32, as produced by `ulid`: 26 chars, no I, L, O or U.
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/**
 * Validates a ULID path parameter (the CHAR(26) primary keys) and normalises
 * it to upper case. A malformed id is a client error (400), which keeps it
 * apart from a well-formed id that matches no record (404).
 */
@Injectable()
export class ParseUlidPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    const id = value.toUpperCase();
    if (!ULID.test(id)) {
      throw new BadRequestException('id must be a 26-character ULID');
    }
    return id;
  }
}
