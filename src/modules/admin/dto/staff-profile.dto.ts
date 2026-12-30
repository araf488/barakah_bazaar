import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { TrimString } from '../../../common/dto/trim.decorator';
import { BANGLADESH_MOBILE_PATTERN } from '../../../common/phone/bangladesh-phone';
import { AuthConstants } from '../../auth/auth.constants';

/**
 * What a staff member keeps up to date about themselves. Both fields are always sent: the body
 * replaces what is stored.
 *
 * No email and no role: the email is how they sign in, and the role is a super admin's to give.
 */
export class UpdateStaffProfileDto {
  @ApiProperty({ maxLength: AuthConstants.FullNameMaxLength, example: 'Rahim Uddin' })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(AuthConstants.FullNameMaxLength)
  fullName!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '01712345678',
    description:
      'Where colleagues can reach them. Null for none. Nobody can sign in with it: that takes a number confirmed with a texted code.',
  })
  @TrimString()
  @ValidateIf((_dto, value: unknown) => value !== null)
  @IsString()
  @Matches(BANGLADESH_MOBILE_PATTERN, { message: 'phone must be a Bangladeshi mobile number' })
  phone!: string | null;
}
