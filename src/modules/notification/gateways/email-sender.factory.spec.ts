import { PinoLogger } from 'nestjs-pino';
import { createMockConfig, createMockLogger } from '../../../../test/support/mocks';
import { createEmailSender, isEmailOn } from './email-sender.factory';
import { NoopEmailSender } from './noop-email.sender';
import { SmtpEmailSender } from './smtp-email.sender';

describe('createEmailSender', () => {
  let logger: jest.Mocked<PinoLogger>;

  beforeEach(() => {
    logger = createMockLogger();
  });

  it('binds the noop sender when EMAIL_PROVIDER is noop', () => {
    const sender = createEmailSender(createMockConfig({ EMAIL_PROVIDER: 'noop' }), logger);

    expect(sender).toBeInstanceOf(NoopEmailSender);
  });

  it('reads EMAIL_PROVIDER rather than always binding noop', async () => {
    const sender = createEmailSender(createMockConfig({ EMAIL_PROVIDER: 'resend' }), logger);

    expect(sender).not.toBeInstanceOf(NoopEmailSender);
    await expect(sender.send({ to: 'a@b.com', subject: 's', body: 'b' })).resolves.toBe(false);
  });

  it('fails rather than reporting success for a provider with no adapter', async () => {
    // 'smtp' now has an adapter (see below); 'resend' is still on the roadmap only.
    const sender = createEmailSender(createMockConfig({ EMAIL_PROVIDER: 'resend' }), logger);

    await expect(sender.send({ to: 'a@b.com', subject: 's', body: 'b' })).resolves.toBe(false);
    expect(logger.error).toHaveBeenCalled();
  });

  it('never logs the body, which carries an invitation token', async () => {
    const sender = createEmailSender(createMockConfig({ EMAIL_PROVIDER: 'resend' }), logger);

    await sender.send({ to: 'a@b.com', subject: 'Invitation', body: 'code super-secret' });

    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('super-secret');
  });

  it('binds the smtp sender when EMAIL_PROVIDER is smtp', () => {
    const sender = createEmailSender(
      createMockConfig({ EMAIL_PROVIDER: 'smtp' }),
      createMockLogger(),
    );

    expect(sender).toBeInstanceOf(SmtpEmailSender);
  });

  it('still refuses a provider with no adapter, rather than silently reporting success', async () => {
    const sender = createEmailSender(
      createMockConfig({ EMAIL_PROVIDER: 'resend' }),
      createMockLogger(),
    );

    await expect(sender.send({ to: 'a@example.com', subject: 's', body: 'b' })).resolves.toBe(
      false,
    );
  });
});

describe('isEmailOn', () => {
  it.each([
    ['noop', false],
    ['smtp', true],
    // No adapter yet, but the operator did ask for real email: a token must stay out of responses.
    ['resend', true],
  ])('with EMAIL_PROVIDER=%s is %s', (provider, expected) => {
    expect(isEmailOn(createMockConfig({ EMAIL_PROVIDER: provider }))).toBe(expected);
  });
});
