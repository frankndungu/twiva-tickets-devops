import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsString,
  Max,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';
import { EventStatus } from '../entities/event.entity.js';

/**
 * Fails unless the decorated ISO-8601 date is strictly later than the date in
 * `property`. When either value is not a parseable date the check passes and
 * leaves the error to the field's own @IsISO8601() rule, so clients get one
 * message per problem.
 */
export function IsAfter(property: string, options?: ValidationOptions) {
  return (target: object, propertyName: string) => {
    registerDecorator({
      name: 'isAfter',
      target: target.constructor,
      propertyName,
      constraints: [property],
      options: {
        message: `${propertyName} must be later than ${property}`,
        ...options,
      },
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const [related] = args.constraints as [string];
          const other = (args.object as Record<string, unknown>)[related];
          const end = Date.parse(String(value));
          const start = Date.parse(String(other));
          if (Number.isNaN(end) || Number.isNaN(start)) return true;
          return end > start;
        },
      },
    });
  };
}

// For a field that may be left out but must not be sent as null.
// (@IsOptional() would also let null through every other rule.)
const unlessOmitted = ValidateIf((_, value) => value !== undefined);

// bigint columns: accept JSON integers that JavaScript can represent exactly.
const MAX_ID = Number.MAX_SAFE_INTEGER;

export class CreateEventDto {
  @IsInt()
  @Min(0)
  @Max(MAX_ID)
  owner_user_id: number;

  @unlessOmitted
  @IsInt()
  @Min(0)
  @Max(MAX_ID)
  twiva_owner_id?: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  venue: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city: string;

  @IsISO8601({ strict: true })
  starts_at: string;

  @IsISO8601({ strict: true })
  @IsAfter('starts_at')
  ends_at: string;

  @unlessOmitted
  @IsEnum(EventStatus)
  status?: EventStatus;

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,64}$/, {
    message:
      'rentgear_referral_id must be 1-64 characters of letters, digits, "_" or "-"',
  })
  rentgear_referral_id: string;

  @unlessOmitted
  @IsInt()
  @Min(0)
  @Max(MAX_ID)
  commerce_product_id?: number;

  @unlessOmitted
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  distribution_campaign_id?: string;
}
