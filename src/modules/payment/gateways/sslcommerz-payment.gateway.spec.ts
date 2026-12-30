import { createHash } from 'node:crypto';
import { IncomingMessage, Server, ServerResponse, createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { PinoLogger } from 'nestjs-pino';
import { createMockConfig, createMockLogger } from '../../../../test/support/mocks';
import {
  GatewayCheckoutRequest,
  GatewayCustomer,
  PaymentGateway,
} from '../ports/payment-gateway.port';
import { SslcommerzPaymentGateway } from './sslcommerz-payment.gateway';

const STORE_ID = 'barakah-store';
const STORE_PASSWORD = 'store-pass&1=2';
const FALLBACK_EMAIL = 'receipts@example.com';

const CREATE_PATH = '/gwprocess/v4/api.php';
const VALIDATE_PATH = '/validator/api/validationserverAPI.php';
const TRANSACTION_PATH = '/validator/api/merchantTransIDvalidationAPI.php';

const PAYMENT_ID = 'BB-20261017-000042-0a1b2c3d4e';
const PAGE_URL = 'https://sandbox.sslcommerz.com/EasyCheckOut/testcde123';
const UNREACHABLE = 'SSLCommerz could not be reached.';
const UNREADABLE = 'SSLCommerz sent an unreadable answer.';

const customer: GatewayCustomer = {
  name: 'Rahima Khatun',
  phone: '+8801712345678',
  email: 'rahima@example.com',
  address: 'House 12, Road 5, Dhanmondi',
  city: 'Dhaka',
  postCode: '1209',
};

const checkoutRequest: GatewayCheckoutRequest = {
  amountPoysha: 123_450n,
  orderNumber: 'BB-20261017-000042',
  callbackUrl: 'https://api.example.com/api/v1/payments/sslcommerz/callback?a=1&b=2',
  notifyUrl: 'https://api.example.com/api/v1/payments/sslcommerz/ipn',
  payerReference: 'BB-20261017-000042',
  customer,
};

const refundRequest = {
  amountPoysha: 50_050n,
  originalReference: PAYMENT_ID,
  transactionId: 'BANK-TRAN-9',
};

const createdAnswer = (overrides: Record<string, unknown> = {}) => ({
  status: 'SUCCESS',
  failedreason: '',
  sessionkey: 'SESSION-1',
  GatewayPageURL: PAGE_URL,
  ...overrides,
});

const paidTry = (overrides: Record<string, unknown> = {}) => ({
  tran_id: PAYMENT_ID,
  val_id: 'VAL-1',
  status: 'VALID',
  ...overrides,
});

const queryAnswer = (...tries: unknown[]) => ({
  APIConnect: 'DONE',
  no_of_trans_found: tries.length,
  element: tries,
});

const validatedAnswer = (overrides: Record<string, unknown> = {}) => ({
  APIConnect: 'DONE',
  status: 'VALID',
  tran_id: PAYMENT_ID,
  val_id: 'VAL-1',
  amount: '1234.50',
  currency: 'BDT',
  currency_type: 'BDT',
  bank_tran_id: 'BANK-TRAN-9',
  value_a: 'BB-20261017-000042',
  card_no: '432149XXXXXX0667',
  risk_level: '0',
  ...overrides,
});

const refundAnswer = (overrides: Record<string, unknown> = {}) => ({
  APIConnect: 'DONE',
  bank_tran_id: 'BANK-TRAN-9',
  refund_ref_id: 'REFUND-7',
  status: 'success',
  errorReason: '',
  ...overrides,
});

interface SentRequest {
  readonly method: string;
  readonly path: string;
  readonly query: Record<string, string>;
  readonly contentType: string | undefined;
  readonly form: Record<string, string>;
}

type Respond = (response: ServerResponse) => void;

const json =
  (body: unknown, status = 200): Respond =>
  (response) => {
    response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  };

const html =
  (status: number): Respond =>
  (response) => {
    response.writeHead(status, { 'Content-Type': 'text/html' }).end('<h1>Error</h1>');
  };

const dropped: Respond = (response) => {
  response.destroy();
};

const silent: Respond = () => undefined;

const readText = async (request: IncomingMessage): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
};

/** Runs against a real HTTP server on this machine, so the encoding and the faults are real too. */
describe('SslcommerzPaymentGateway', () => {
  let server: Server;
  let baseUrl: string;
  let requests: SentRequest[];
  let answers: Record<string, Respond>;
  let logger: jest.Mocked<PinoLogger>;

  const build = (extra: Record<string, unknown> = {}): SslcommerzPaymentGateway =>
    new SslcommerzPaymentGateway(
      createMockConfig({
        PAYMENT_API_URL: baseUrl,
        PAYMENT_STORE_ID: STORE_ID,
        PAYMENT_STORE_PASSWORD: STORE_PASSWORD,
        PAYMENT_FALLBACK_EMAIL: FALLBACK_EMAIL,
        ...extra,
      }),
      logger,
    );

  const logged = (): string =>
    JSON.stringify([logger.info, logger.warn, logger.error].map((log) => log.mock.calls));

  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const url = new URL(request.url ?? '/', baseUrl);
    const text = await readText(request);
    requests.push({
      method: request.method ?? '',
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      contentType: request.headers['content-type'],
      form: Object.fromEntries(new URLSearchParams(text)),
    });
    (answers[url.pathname] ?? html(404))(response);
  };

  beforeAll(async () => {
    server = createServer((request, response) => void handle(request, response));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    logger = createMockLogger();
    requests = [];
    answers = {};
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('charge', () => {
    it('refuses a one-call charge without sending anything', async () => {
      const gateway: PaymentGateway = build();

      await expect(
        gateway.charge({ amountPoysha: 100_000n, orderNumber: 'BB-1', payerPhone: null }),
      ).resolves.toMatchObject({ ok: false, reference: null, pending: false });
      expect(requests).toEqual([]);
    });
  });

  describe('createCheckout', () => {
    it('posts the order as a form, with the credentials in the body and not in the URL', async () => {
      answers[CREATE_PATH] = json(createdAnswer());

      const result = await build().createCheckout(checkoutRequest);

      expect(requests).toHaveLength(1);
      const [sent] = requests;
      expect(sent.method).toBe('POST');
      expect(sent.path).toBe('/gwprocess/v4/api.php');
      expect(sent.query).toEqual({});
      expect(sent.contentType).toMatch(/^application\/x-www-form-urlencoded/);
      expect(sent.form).toEqual({
        store_id: 'barakah-store',
        store_passwd: 'store-pass&1=2',
        total_amount: '1234.50',
        currency: 'BDT',
        tran_id: expect.stringMatching(/^BB-20261017-000042-[0-9a-f]{10}$/) as string,
        success_url: 'https://api.example.com/api/v1/payments/sslcommerz/callback?a=1&b=2',
        fail_url: 'https://api.example.com/api/v1/payments/sslcommerz/callback?a=1&b=2',
        cancel_url: 'https://api.example.com/api/v1/payments/sslcommerz/callback?a=1&b=2',
        ipn_url: 'https://api.example.com/api/v1/payments/sslcommerz/ipn',
        emi_option: '0',
        cus_name: 'Rahima Khatun',
        cus_email: 'rahima@example.com',
        cus_phone: '01712345678',
        cus_add1: 'House 12, Road 5, Dhanmondi',
        cus_city: 'Dhaka',
        cus_postcode: '1209',
        cus_country: 'Bangladesh',
        shipping_method: 'NO',
        num_of_item: '1',
        product_name: 'Grocery order',
        product_category: 'Grocery',
        product_profile: 'physical-goods',
        value_a: 'BB-20261017-000042',
      });
      expect(result).toEqual({
        ok: true,
        paymentId: sent.form.tran_id,
        redirectUrl: 'https://sandbox.sslcommerz.com/EasyCheckOut/testcde123',
      });
    });

    it('names no notification address when there is none', async () => {
      answers[CREATE_PATH] = json(createdAnswer());

      await build().createCheckout({ ...checkoutRequest, notifyUrl: null });

      expect(requests[0].form).not.toHaveProperty('ipn_url');
    });

    it('gives every attempt at one order its own transaction id', async () => {
      answers[CREATE_PATH] = json(createdAnswer());
      const gateway = build();

      await gateway.createCheckout(checkoutRequest);
      await gateway.createCheckout(checkoutRequest);

      expect(requests[0].form.tran_id).not.toBe(requests[1].form.tran_id);
    });

    it('keeps the transaction id within 30 characters for a long order number', async () => {
      answers[CREATE_PATH] = json(createdAnswer());

      await build().createCheckout({
        ...checkoutRequest,
        orderNumber: 'BB-20261017-000042-LONGER',
      });

      expect(requests[0].form.tran_id).toMatch(/^BB-20261017-000042--[0-9a-f]{10}$/);
      expect(requests[0].form.tran_id).toHaveLength(30);
      expect(requests[0].form.value_a).toBe('BB-20261017-000042-LONGER');
    });

    it.each([
      ['no email', null],
      ['an email over 50 characters', `${'a'.repeat(39)}@example.com`],
    ])("gives the shop's own address for a customer with %s", async (_case, email) => {
      answers[CREATE_PATH] = json(createdAnswer());

      await build().createCheckout({ ...checkoutRequest, customer: { ...customer, email } });

      expect(requests[0].form.cus_email).toBe('receipts@example.com');
    });

    it('sends an email of exactly 50 characters as it is', async () => {
      answers[CREATE_PATH] = json(createdAnswer());
      const email = `${'a'.repeat(38)}@example.com`;

      await build().createCheckout({ ...checkoutRequest, customer: { ...customer, email } });

      expect(requests[0].form.cus_email).toBe(email);
    });

    it('cuts long details to what SSLCommerz takes and leaves out a missing post code', async () => {
      answers[CREATE_PATH] = json(createdAnswer());

      await build().createCheckout({
        ...checkoutRequest,
        customer: {
          name: 'n'.repeat(120),
          phone: `+44${'1'.repeat(30)}`,
          email: null,
          address: 'a'.repeat(300),
          city: 'c'.repeat(80),
          postCode: null,
        },
      });

      const { form } = requests[0];
      expect(form.cus_name).toBe('n'.repeat(50));
      expect(form.cus_phone).toBe(`+44${'1'.repeat(17)}`);
      expect(form.cus_add1).toBe('a'.repeat(50));
      expect(form.cus_city).toBe('c'.repeat(50));
      expect(form).not.toHaveProperty('cus_postcode');
    });

    it('carries a Bangla name and address unharmed', async () => {
      answers[CREATE_PATH] = json(createdAnswer());

      await build().createCheckout({
        ...checkoutRequest,
        customer: { ...customer, name: 'রহিমা খাতুন', address: 'বাড়ি ১২, ধানমন্ডি' },
      });

      expect(requests[0].form.cus_name).toBe('রহিমা খাতুন');
      expect(requests[0].form.cus_add1).toBe('বাড়ি ১২, ধানমন্ডি');
    });

    it.each([999n, 50_000_001n])('refuses %s poysha without calling SSLCommerz', async (amount) => {
      const result = await build().createCheckout({ ...checkoutRequest, amountPoysha: amount });

      expect(result).toEqual({
        ok: false,
        failureReason: 'SSLCommerz takes payments from 10 to 500,000 taka.',
      });
      expect(requests).toEqual([]);
    });

    it.each([
      [1_000n, '10.00'],
      [50_000_000n, '500000.00'],
    ])('takes %s poysha, at the edge of the range', async (amount, total) => {
      answers[CREATE_PATH] = json(createdAnswer());

      const result = await build().createCheckout({ ...checkoutRequest, amountPoysha: amount });

      expect(result.ok).toBe(true);
      expect(requests[0].form.total_amount).toBe(total);
    });

    it("answers with SSLCommerz's reason, stripped of anything but letters", async () => {
      answers[CREATE_PATH] = json({
        status: 'FAILED',
        failedreason: 'Store Credential Error for 01898765432 <b>',
        GatewayPageURL: '',
      });

      await expect(build().createCheckout(checkoutRequest)).resolves.toEqual({
        ok: false,
        failureReason: 'SSLCommerz answered: Store Credential Error for  b',
      });
    });

    it.each([
      ['a FAILED status beside a page address', json(createdAnswer({ status: 'FAILED' }))],
      ['no page address', json(createdAnswer({ GatewayPageURL: '' }))],
      ['a page address over http', json(createdAnswer({ GatewayPageURL: 'http://evil.example' }))],
      ['a page address that is a script', json(createdAnswer({ GatewayPageURL: 'javascript:1' }))],
      ['a page address that is no URL', json(createdAnswer({ GatewayPageURL: 'nonsense' }))],
      ['an error page', html(502)],
      ['a good body under a server error', json(createdAnswer(), 500)],
      ['a JSON list', json([createdAnswer()])],
    ])('sends the customer nowhere on %s', async (_case, respond) => {
      answers[CREATE_PATH] = respond;

      await expect(build().createCheckout(checkoutRequest)).resolves.toEqual({
        ok: false,
        failureReason: UNREADABLE,
      });
    });
  });

  describe.each(['executeCheckout', 'queryCheckout'] as const)('%s', (operation) => {
    const ask = () => build()[operation](PAYMENT_ID);

    it('finds the payment by our id and proves it by the validation id', async () => {
      answers[TRANSACTION_PATH] = json(queryAnswer(paidTry()));
      answers[VALIDATE_PATH] = json(validatedAnswer());

      await expect(ask()).resolves.toEqual({
        kind: 'completed',
        transactionId: 'BANK-TRAN-9',
        amountPoysha: 123_450n,
        currency: 'BDT',
        orderNumber: 'BB-20261017-000042',
        risky: false,
      });
      expect(requests.map(({ method, path, query }) => ({ method, path, query }))).toEqual([
        {
          method: 'GET',
          path: '/validator/api/merchantTransIDvalidationAPI.php',
          query: {
            tran_id: PAYMENT_ID,
            store_id: 'barakah-store',
            store_passwd: 'store-pass&1=2',
            v: '1',
            format: 'json',
          },
        },
        {
          method: 'GET',
          path: '/validator/api/validationserverAPI.php',
          query: {
            val_id: 'VAL-1',
            store_id: 'barakah-store',
            store_passwd: 'store-pass&1=2',
            v: '1',
            format: 'json',
          },
        },
      ]);
    });

    it('takes a payment that was validated before', async () => {
      answers[TRANSACTION_PATH] = json(queryAnswer(paidTry({ status: 'VALIDATED' })));
      answers[VALIDATE_PATH] = json(validatedAnswer({ status: 'VALIDATED' }));

      await expect(ask()).resolves.toMatchObject({ kind: 'completed' });
    });

    it('takes the paid try among failed ones', async () => {
      answers[TRANSACTION_PATH] = json(
        queryAnswer({ status: 'FAILED' }, paidTry(), { status: 'CANCELLED' }),
      );
      answers[VALIDATE_PATH] = json(validatedAnswer());

      await expect(ask()).resolves.toMatchObject({ kind: 'completed' });
    });

    it('believes the validation call and not the query about the amount and the order', async () => {
      answers[TRANSACTION_PATH] = json(
        queryAnswer(paidTry({ amount: '9999.00', value_a: 'BB-OTHER', bank_tran_id: 'OTHER' })),
      );
      answers[VALIDATE_PATH] = json(validatedAnswer());

      await expect(ask()).resolves.toMatchObject({
        transactionId: 'BANK-TRAN-9',
        amountPoysha: 123_450n,
        orderNumber: 'BB-20261017-000042',
      });
    });

    it('reports the currency asked for, so a foreign amount is not taken for taka', async () => {
      answers[TRANSACTION_PATH] = json(queryAnswer(paidTry()));
      answers[VALIDATE_PATH] = json(validatedAnswer({ currency_type: 'USD' }));

      await expect(ask()).resolves.toMatchObject({ kind: 'completed', currency: 'USD' });
    });

    it('reads an amount sent as a number', async () => {
      answers[TRANSACTION_PATH] = json(queryAnswer(paidTry()));
      answers[VALIDATE_PATH] = json(validatedAnswer({ amount: 1234.5 }));

      await expect(ask()).resolves.toMatchObject({ amountPoysha: 123_450n });
    });

    it('settles one try and calls for a person when two were paid', async () => {
      answers[TRANSACTION_PATH] = json(queryAnswer(paidTry(), paidTry({ val_id: 'VAL-2' })));
      answers[VALIDATE_PATH] = json(validatedAnswer());

      await expect(ask()).resolves.toMatchObject({ kind: 'completed' });
      expect(requests[1].query.val_id).toBe('VAL-1');
      expect(logger.error).toHaveBeenCalledWith(
        { paymentId: PAYMENT_ID, count: 2 },
        'SSLCommerz reports more than one paid try for one payment',
      );
    });

    it.each(['1', 1])('takes a payment marked risky (%j) and warns about it', async (risk) => {
      answers[TRANSACTION_PATH] = json(queryAnswer(paidTry()));
      answers[VALIDATE_PATH] = json(validatedAnswer({ risk_level: risk }));

      await expect(ask()).resolves.toMatchObject({ kind: 'completed', risky: true });
      expect(logger.warn).toHaveBeenCalledWith(
        { paymentId: PAYMENT_ID, orderNumber: 'BB-20261017-000042' },
        'SSLCommerz marked a payment as risky',
      );
    });

    it('says nothing in the log about an ordinary payment', async () => {
      answers[TRANSACTION_PATH] = json(queryAnswer(paidTry()));
      answers[VALIDATE_PATH] = json(validatedAnswer());

      await ask();

      expect(logged()).toBe('[[],[],[]]');
    });

    it.each([
      ['FAILED', 'failed', ['FAILED']],
      ['CANCELLED', 'cancelled', ['CANCELLED']],
      ['EXPIRED', 'expired', ['EXPIRED']],
      ['FAILED', 'failed', ['CANCELLED', 'FAILED']],
      ['CANCELLED', 'cancelled', ['EXPIRED', 'CANCELLED']],
    ])('reads tries ending in %s as %s (%j)', async (word, kind, statuses) => {
      answers[TRANSACTION_PATH] = json(queryAnswer(...statuses.map((status) => ({ status }))));

      await expect(ask()).resolves.toEqual({
        kind,
        reason: `SSLCommerz reported the payment as ${word}.`,
      });
      expect(requests).toHaveLength(1);
    });

    it.each([
      ['nobody has tried to pay yet', []],
      ['the customer is on the page', [{ status: 'UNATTEMPTED' }]],
      ['one try is still open beside a failed one', [{ status: 'FAILED' }, { status: 'PENDING' }]],
      ['the word is one we do not know', [{ status: 'SOMETHING_NEW' }]],
      ['the word is in another case', [{ status: 'failed' }]],
      ['there is no word at all', [{}]],
    ])('leaves the payment open when %s', async (_case, tries) => {
      answers[TRANSACTION_PATH] = json(queryAnswer(...tries));

      await expect(ask()).resolves.toEqual({ kind: 'pending' });
    });

    it.each([
      ['an error page', html(502), UNREADABLE],
      ['a paid answer under a server error', json(queryAnswer(paidTry()), 500), undefined],
      ['refused credentials', json({ APIConnect: 'INVALID_REQUEST' }), 'INVALID_REQUEST'],
      ['no list of tries', json({ APIConnect: 'DONE' }), 'DONE'],
      ['a list holding something else', json(queryAnswer('VALID')), 'DONE'],
      ['a list without APIConnect', json({ element: [{ status: 'FAILED' }] }), UNREADABLE],
    ])('decides nothing when the query answers with %s', async (_case, respond, reason) => {
      answers[TRANSACTION_PATH] = respond;

      await expect(ask()).resolves.toEqual({
        kind: 'error',
        reason: expect.stringContaining(reason ?? 'SSLCommerz answered: DONE') as string,
      });
      expect(requests).toHaveLength(1);
    });

    it('decides nothing when a paid try has no validation id', async () => {
      answers[TRANSACTION_PATH] = json(queryAnswer(paidTry({ val_id: '' })));

      await expect(ask()).resolves.toEqual({
        kind: 'error',
        reason: 'SSLCommerz completed the payment without usable details.',
      });
    });

    it.each([
      ['an invalid transaction', json({ status: 'INVALID_TRANSACTION' })],
      ['a failed payment', json(validatedAnswer({ status: 'FAILED' }))],
      ['an error page', html(500)],
      ['a valid body under a server error', json(validatedAnswer(), 503)],
      ['a dropped connection', dropped],
    ])('never settles when the validation answers with %s', async (_case, respond) => {
      answers[TRANSACTION_PATH] = json(queryAnswer(paidTry()));
      answers[VALIDATE_PATH] = respond;

      await expect(ask()).resolves.toMatchObject({ kind: 'error' });
    });

    it.each([
      ['another transaction id', { tran_id: 'BB-20261017-000042-ffffffffff' }],
      ['no transaction id', { tran_id: undefined }],
      ['no bank transaction id', { bank_tran_id: '' }],
      ['no currency', { currency_type: undefined }],
      ['no order number', { value_a: '' }],
      ['no amount', { amount: undefined }],
      ['a zero amount', { amount: '0.00' }],
      ['an amount that is not one', { amount: '1,234.50' }],
    ])('never settles a validated payment with %s', async (_case, overrides) => {
      answers[TRANSACTION_PATH] = json(queryAnswer(paidTry()));
      answers[VALIDATE_PATH] = json(validatedAnswer(overrides));

      await expect(ask()).resolves.toEqual({
        kind: 'error',
        reason: 'SSLCommerz completed the payment without usable details.',
      });
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  describe('refund', () => {
    it('asks once, by the bank transaction id, and says the money is still to come', async () => {
      answers[TRANSACTION_PATH] = json(refundAnswer());

      await expect(build().refund(refundRequest)).resolves.toEqual({
        ok: true,
        reference: 'REFUND-7',
        pending: true,
        failureReason: null,
        ambiguous: false,
      });
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({
        method: 'GET',
        path: '/validator/api/merchantTransIDvalidationAPI.php',
        query: {
          bank_tran_id: 'BANK-TRAN-9',
          refund_amount: '500.50',
          refund_remarks: 'Order could not accept the payment',
          refe_id: PAYMENT_ID,
          store_id: 'barakah-store',
          store_passwd: 'store-pass&1=2',
          v: '1',
          format: 'json',
        },
      });
      // Without `tran_id`, or the same address would answer a query instead of refunding.
      expect(requests[0].query).not.toHaveProperty('tran_id');
    });

    it('sends nothing without a bank transaction id', async () => {
      await expect(
        build().refund({ ...refundRequest, transactionId: null }),
      ).resolves.toMatchObject({
        ok: false,
        ambiguous: false,
        failureReason: 'There is no SSLCommerz bank transaction id to refund.',
      });
      expect(requests).toEqual([]);
    });

    it.each([
      [
        'a stated refusal',
        json(refundAnswer({ status: 'failed', errorReason: 'Amount exceeds the payment' })),
        'SSLCommerz answered: Amount exceeds the payment',
      ],
      [
        'refused credentials',
        json({ APIConnect: 'INVALID_REQUEST' }),
        'SSLCommerz answered: INVALID_REQUEST',
      ],
      ['a turned away call', json({ APIConnect: 'FAILED' }), 'SSLCommerz answered: FAILED'],
      ['an inactive store', json({ APIConnect: 'INACTIVE' }), 'SSLCommerz answered: INACTIVE'],
      ['a client error with a body', json({ status: 'bad' }, 400), 'SSLCommerz answered: bad'],
      [
        // Word for word what the sandbox says: nothing is started, and the id is the other refund's.
        'another refund of the same payment still under way',
        json(refundAnswer({ status: 'processing', errorReason: 'Already refund initiated!' })),
        'SSLCommerz answered: Already refund initiated',
      ],
    ])('may be tried again after %s', async (_case, respond, failureReason) => {
      answers[TRANSACTION_PATH] = respond;

      await expect(build().refund(refundRequest)).resolves.toEqual({
        ok: false,
        reference: null,
        pending: false,
        failureReason,
        ambiguous: false,
      });
    });

    it.each([
      ['a refund under way with no reason given', json(refundAnswer({ status: 'processing' }))],
      [
        'a refund under way without APIConnect',
        json(
          refundAnswer({
            APIConnect: undefined,
            status: 'processing',
            errorReason: 'Already refund initiated!',
          }),
        ),
      ],
      ['a word we do not know', json(refundAnswer({ status: 'queued' }))],
      ['success without a reference', json(refundAnswer({ refund_ref_id: '' }))],
      ['success without APIConnect', json(refundAnswer({ APIConnect: undefined }))],
      ['a refusal under a server error', json(refundAnswer({ status: 'failed' }), 500)],
      ['an error page', html(404)],
      ['a server error', html(503)],
      ['a dropped connection', dropped],
    ])('must not be tried again after %s', async (_case, respond) => {
      answers[TRANSACTION_PATH] = respond;

      await expect(build().refund(refundRequest)).resolves.toMatchObject({
        ok: false,
        ambiguous: true,
      });
      expect(requests).toHaveLength(1);
    });
  });

  describe('queryRefund', () => {
    const progressAnswer = (overrides: Record<string, unknown> = {}) =>
      refundAnswer({ status: 'refunded', ...overrides });

    it('asks once, by the refund id, and changes nothing there', async () => {
      answers[TRANSACTION_PATH] = json(progressAnswer());

      await expect(build().queryRefund('REFUND-7')).resolves.toEqual({ kind: 'refunded' });
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({
        method: 'GET',
        path: '/validator/api/merchantTransIDvalidationAPI.php',
        query: {
          refund_ref_id: 'REFUND-7',
          store_id: 'barakah-store',
          store_passwd: 'store-pass&1=2',
          v: '1',
          format: 'json',
        },
      });
      // With either of these the same address would ask for a new refund.
      expect(requests[0].query).not.toHaveProperty('bank_tran_id');
      expect(requests[0].query).not.toHaveProperty('refund_amount');
    });

    it('reads one still under way as pending', async () => {
      answers[TRANSACTION_PATH] = json(progressAnswer({ status: 'processing' }));

      await expect(build().queryRefund('REFUND-7')).resolves.toEqual({ kind: 'pending' });
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('reads one cancelled there as refused', async () => {
      answers[TRANSACTION_PATH] = json(progressAnswer({ status: 'cancelled' }));

      await expect(build().queryRefund('REFUND-7')).resolves.toEqual({
        kind: 'refused',
        reason: 'SSLCommerz cancelled the refund after accepting it.',
      });
    });

    it.each([
      ['a word we do not know', json(progressAnswer({ status: 'success' }))],
      ['no status', json(progressAnswer({ status: undefined }))],
      ['another refund', json(progressAnswer({ refund_ref_id: 'REFUND-8' }))],
      ['no refund id', json(progressAnswer({ refund_ref_id: undefined }))],
      ['a refused call', json(progressAnswer({ APIConnect: 'INVALID_REQUEST' }))],
      ['a cancellation under a server error', json(progressAnswer({ status: 'cancelled' }), 500)],
      ['an error page', html(503)],
      ['a dropped connection', dropped],
    ])('decides nothing on %s', async (_case, respond) => {
      answers[TRANSACTION_PATH] = respond;

      await expect(build().queryRefund('REFUND-7')).resolves.toMatchObject({ kind: 'error' });
    });

    it('sends nothing without its settings', async () => {
      await expect(
        build({ PAYMENT_STORE_ID: undefined }).queryRefund('REFUND-7'),
      ).resolves.toMatchObject({ kind: 'error' });
      expect(requests).toEqual([]);
    });
  });

  describe('paymentIdFromNotification', () => {
    /**
     * A real notification with its real signature, from SSLCommerz's Python sample
     * (github.com/sslcommerz/SSLCommerz-Python, test.py), signed with the sample store's password.
     */
    const SAMPLE_PASSWORD = 'test_testemi@ssl';
    const sample: Readonly<Record<string, string>> = {
      tran_id: '5E121A0D01F92',
      val_id: '200105225826116qFnATY9sHIwo',
      amount: '10.00',
      card_type: 'VISA-Dutch Bangla',
      store_amount: '9.75',
      card_no: '418117XXXXXX6675',
      bank_tran_id: '200105225825DBgSoRGLvczhFjj',
      status: 'VALID',
      tran_date: '2020-01-05 22:58:21',
      currency: 'BDT',
      card_issuer: 'TRUST BANK, LTD.',
      card_brand: 'VISA',
      card_issuer_country: 'Bangladesh',
      card_issuer_country_code: 'BD',
      store_id: 'test_testemi',
      verify_sign: 'd42fab70ae0bcbda5280e7baffef60b0',
      verify_key:
        'amount,bank_tran_id,base_fair,card_brand,card_issuer,card_issuer_country,card_issuer_country_code,card_no,card_type,currency,currency_amount,currency_rate,currency_type,risk_level,risk_title,status,store_amount,store_id,tran_date,tran_id,val_id,value_a,value_b,value_c,value_d',
      currency_type: 'BDT',
      currency_amount: '10.00',
      currency_rate: '1.0000',
      base_fair: '0.00',
      value_a: '',
      value_b: '',
      value_c: '',
      value_d: '',
      risk_level: '0',
      risk_title: 'Safe',
    };
    const read = (
      notification: unknown,
      settings: Record<string, unknown> = { PAYMENT_STORE_PASSWORD: SAMPLE_PASSWORD },
    ): string | null => build(settings).paymentIdFromNotification(notification);

    it("reads the payment out of SSLCommerz's own signed sample", () => {
      expect(read(sample)).toBe('5E121A0D01F92');
    });

    it('asks SSLCommerz nothing', () => {
      read(sample);

      expect(requests).toEqual([]);
    });

    it('does not mind the order the signed fields are listed in, nor fields nobody signed', () => {
      expect(
        read({
          ...sample,
          verify_key: sample.verify_key.split(',').reverse().join(','),
          verify_sign_sha2: 'ignored',
        }),
      ).toBe('5E121A0D01F92');
    });

    it('reads a signed field that was not posted as an empty one', () => {
      expect(read({ ...sample, value_d: undefined })).toBe('5E121A0D01F92');
    });

    it('refuses it under another store password', () => {
      expect(read(sample, { PAYMENT_STORE_PASSWORD: 'another' })).toBeNull();
    });

    it.each(Object.keys(sample).filter((name) => !name.startsWith('verify_')))(
      'refuses it once %s was changed',
      (name) => {
        expect(read({ ...sample, [name]: `${sample[name]}1` })).toBeNull();
      },
    );

    it('refuses the signature of one payment moved onto another', () => {
      // The signed text stays the same to the byte: the date field swallows the real tran_id.
      const { tran_date, tran_id, verify_key } = sample;

      expect(
        read({
          ...sample,
          tran_date: `${tran_date}&tran_id=${tran_id}`,
          tran_id: 'SOMEBODY-ELSES',
          verify_key: verify_key.replace('tran_id,val_id', 'val_id'),
        }),
      ).toBeNull();
    });

    it('never lets a posted store_passwd stand in for the real one', () => {
      const fields = { store_passwd: 'x', tran_id: 'FORGED' };
      // eslint-disable-next-line sonarjs/hashing -- the hash SSLCommerz signs with, not our choice
      const signature = createHash('md5').update('store_passwd=x&tran_id=FORGED').digest('hex');

      expect(
        read({ ...fields, verify_key: 'store_passwd,tran_id', verify_sign: signature }),
      ).toBeNull();
    });

    it.each([
      ['no body', undefined],
      ['null', null],
      ['text', 'tran_id=5E121A0D01F92'],
      ['a list', [sample]],
      ['an empty form', {}],
      ['no signature', { ...sample, verify_sign: undefined }],
      ['a blank signature', { ...sample, verify_sign: '' }],
      ['a short signature', { ...sample, verify_sign: 'd42f' }],
      ['a signature given twice', { ...sample, verify_sign: [sample.verify_sign, 'x'] }],
      ['no list of signed fields', { ...sample, verify_key: undefined }],
      ['a list of signed fields given twice', { ...sample, verify_key: [sample.verify_key, 'x'] }],
      ['a payment given twice', { ...sample, tran_id: ['5E121A0D01F92', 'x'] }],
      ['a signed name every object has', { ...sample, verify_key: 'tran_id,constructor' }],
    ])('refuses %s', (_label, notification) => {
      expect(read(notification)).toBeNull();
    });

    it('refuses everything while the store is not configured', () => {
      expect(read(sample, { PAYMENT_STORE_PASSWORD: undefined })).toBeNull();
    });

    it('logs nothing about a refused notification', () => {
      read({ ...sample, verify_sign: 'wrong' });

      expect(logger.warn).not.toHaveBeenCalled();
      expect(logger.error).not.toHaveBeenCalled();
    });
  });

  describe('faults and secrets', () => {
    const operations = {
      createCheckout: (gateway: SslcommerzPaymentGateway) =>
        gateway.createCheckout(checkoutRequest),
      queryCheckout: (gateway: SslcommerzPaymentGateway) => gateway.queryCheckout(PAYMENT_ID),
      refund: (gateway: SslcommerzPaymentGateway) => gateway.refund(refundRequest),
    };
    const names = Object.keys(operations) as (keyof typeof operations)[];
    const answerAll = (respond: Respond): void => {
      answers = { [CREATE_PATH]: respond, [TRANSACTION_PATH]: respond };
    };
    const reasonIn = (result: object): unknown =>
      'failureReason' in result ? result.failureReason : (result as { reason: string }).reason;

    it.each(names)('%s survives a dropped connection', async (name) => {
      answerAll(dropped);

      expect(reasonIn(await operations[name](build()))).toBe(UNREACHABLE);
    });

    it.each(names)('%s gives up after fifteen seconds', async (name) => {
      const realTimeout = AbortSignal.timeout.bind(AbortSignal);
      const timeout = jest.spyOn(AbortSignal, 'timeout').mockImplementation(() => realTimeout(20));
      answerAll(silent);

      expect(reasonIn(await operations[name](build()))).toBe(UNREACHABLE);
      expect(timeout).toHaveBeenCalledWith(15_000);
      expect(logger.error).toHaveBeenCalledWith(
        { operation: 'send', errorName: 'TimeoutError' },
        'Exception occurred in SslcommerzPaymentGateway',
      );
    });

    it.each(names)('%s never follows a redirect with the password in hand', async (name) => {
      answerAll((response) => {
        response.writeHead(307, { Location: '/elsewhere' }).end();
      });

      expect(reasonIn(await operations[name](build()))).toBe(UNREACHABLE);
      expect(requests.map(({ path }) => path)).not.toContain('/elsewhere');
    });

    it.each(names)('%s survives a fault of our own', async (name) => {
      const gateway = build({ PAYMENT_API_URL: 'not a url' });

      expect(reasonIn(await operations[name](gateway))).toBe(UNREACHABLE);
      expect(requests).toEqual([]);
    });

    it.each(
      names.flatMap((name) =>
        [
          'PAYMENT_API_URL',
          'PAYMENT_STORE_ID',
          'PAYMENT_STORE_PASSWORD',
          'PAYMENT_FALLBACK_EMAIL',
        ].map((key) => [name, key] as const),
      ),
    )('%s sends nothing without %s', async (name, key) => {
      const result = await operations[name](build({ [key]: undefined }));

      expect(reasonIn(result)).toBe(UNREACHABLE);
      expect(requests).toEqual([]);
      expect(logger.error).toHaveBeenCalledWith('SSLCommerz is not configured; request not sent');
    });

    it('says that a refusal quoted the request, instead of passing the quote on', async () => {
      answers[CREATE_PATH] = json({ status: 'FAILED', failedreason: `No store ${STORE_ID}` });

      await expect(build().createCheckout(checkoutRequest)).resolves.toEqual({
        ok: false,
        failureReason: 'SSLCommerz refused the request and quoted it back.',
      });
    });

    it('may try a refund again when it was never sent', async () => {
      await expect(
        build({ PAYMENT_STORE_ID: undefined }).refund(refundRequest),
      ).resolves.toMatchObject({ ambiguous: false });
    });

    it('takes a base URL that ends in slashes', async () => {
      answers[CREATE_PATH] = json(createdAnswer());

      await build({ PAYMENT_API_URL: `${baseUrl}//` }).createCheckout(checkoutRequest);

      expect(requests[0].path).toBe('/gwprocess/v4/api.php');
    });

    it.each([
      ['a dropped connection', dropped],
      ['an error page', html(500)],
      [
        'an answer that repeats what was sent',
        json({
          APIConnect: `FAILED ${STORE_PASSWORD}`,
          errorReason: `Refused for ${STORE_ID}`,
          failedreason: `Bad store_passwd=${STORE_PASSWORD}, phone ${customer.phone}, card 4321498888880667`,
        }),
      ],
    ])('logs no address, credential or customer detail on %s', async (_case, respond) => {
      answerAll(respond);

      const results: unknown[] = [];
      for (const name of names) {
        results.push(await operations[name](build()));
      }

      const text = logged() + JSON.stringify(results);
      expect(text).toContain('SSLCommerz');
      for (const secret of [
        STORE_PASSWORD,
        STORE_ID,
        'store-pass',
        '127.0.0.1',
        'http:',
        '1712345678',
        'Rahima',
        'example.com',
        'Dhanmondi',
        '4321498888880667',
      ]) {
        expect(text).not.toContain(secret);
      }
    });
  });
});
