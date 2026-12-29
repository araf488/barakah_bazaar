import { Injectable } from '@nestjs/common';
import { AuthRepository } from '../auth/auth.repository';
import { PasswordHasher } from '../auth/crypto/password-hasher';
import { PasswordResetService } from '../auth/password-reset/password-reset.service';

/**
 * What opening a customer account needs from the auth module: looking the address up, hashing the
 * placeholder password and asking for the email that lets the customer choose a real one.
 */
@Injectable()
export class CustomerAccountDependencies {
  constructor(
    readonly users: AuthRepository,
    readonly hasher: PasswordHasher,
    readonly passwordReset: PasswordResetService,
  ) {}
}
