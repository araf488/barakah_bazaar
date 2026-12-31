import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { MetadataKeys } from '../../common/constants/app.constants';
import { FindGuestOrderDto, GuestDeliveryDto, PlaceGuestOrderDto } from './dto/guest-order.dto';
import { GuestOrderController } from './guest-order.controller';
import { GuestOrderService } from './guest-order.service';

describe('GuestOrderController', () => {
  let service: Record<'place' | 'quote' | 'listDeliverySlots' | 'find', jest.Mock>;
  let logger: jest.Mocked<PinoLogger>;
  let controller: GuestOrderController;

  beforeEach(() => {
    service = {
      place: jest.fn(),
      quote: jest.fn(),
      listDeliverySlots: jest.fn(),
      find: jest.fn(),
    };
    logger = createMockLogger();
    controller = new GuestOrderController(service as unknown as GuestOrderService, logger);
  });

  const delivery = new GuestDeliveryDto();

  it('is open to people without an account', () => {
    expect(Reflect.getMetadata(MetadataKeys.IsPublic, GuestOrderController)).toBe(true);
  });

  it.each([
    ['place', 'place', new PlaceGuestOrderDto()],
    ['quote', 'quote', delivery],
    ['find', 'find', new FindGuestOrderDto()],
  ] as const)('%s hands the request over and answers what comes back', async (route, call, dto) => {
    const data = { orderNumber: 'BB-1' };
    service[call].mockResolvedValue({ ok: true, data });

    await expect((controller[route] as (body: unknown) => Promise<unknown>)(dto)).resolves.toBe(
      data,
    );
    expect(service[call]).toHaveBeenCalledWith(dto);
  });

  it('writes the day of each window the way a form sends it back', async () => {
    service.listDeliverySlots.mockResolvedValue({
      ok: true,
      data: [
        {
          slotId: 's1',
          date: new Date('2027-01-02T00:00:00.000Z'),
          startMinute: 540,
          endMinute: 660,
          remaining: 3,
          supportsPerishable: false,
        },
      ],
    });

    await expect(controller.deliverySlots(delivery)).resolves.toEqual([
      {
        slotId: 's1',
        date: '2027-01-02',
        startMinute: 540,
        endMinute: 660,
        remaining: 3,
        supportsPerishable: false,
      },
    ]);
  });

  it.each([
    ['place', 'place'],
    ['quote', 'quote'],
    ['deliverySlots', 'listDeliverySlots'],
    ['find', 'find'],
  ] as const)('%s turns a refusal into its status, and logs it', async (route, call) => {
    service[call].mockResolvedValue({ ok: false, status: 409, message: 'Not like this.' });

    await expect(
      (controller[route] as (body: unknown) => Promise<unknown>)(delivery),
    ).rejects.toMatchObject({ status: 409, message: 'Not like this.' });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
