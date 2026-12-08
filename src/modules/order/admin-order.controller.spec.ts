import { HttpException, HttpStatus } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { MetadataKeys } from '../../common/constants/app.constants';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { OrderStatus, UserRole } from '../../infra/prisma/prisma-client';
import { AdminOrderController } from './admin-order.controller';
import { AdminOrderQueryDto } from './dto/order.dto';
import { OrderService } from './order.service';

const staff: AuthenticatedUser = {
  userId: 'sub-9',
  sessionId: 'session-9',
  email: 'ops@example.com',
  role: UserRole.OPS,
};

describe('AdminOrderController', () => {
  let orders: { listAllOrders: jest.Mock; getOrderForStaff: jest.Mock; transitionOrder: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let controller: AdminOrderController;

  beforeEach(() => {
    orders = {
      listAllOrders: jest.fn(),
      getOrderForStaff: jest.fn(),
      transitionOrder: jest.fn(),
    };
    logger = createMockLogger();
    controller = new AdminOrderController(orders as unknown as OrderService, logger);
  });

  it('is for super admins and operations only', () => {
    expect(new Reflector().get(MetadataKeys.Roles, AdminOrderController)).toEqual([
      UserRole.SUPER_ADMIN,
      UserRole.OPS,
    ]);
  });

  it('passes the search through to the list', async () => {
    const page = { items: [], meta: {} };
    orders.listAllOrders.mockResolvedValue({ ok: true, data: page });
    const query = Object.assign(new AdminOrderQueryDto(), {
      search: 'BB-2026',
      status: OrderStatus.PLACED,
    });

    await expect(controller.list(query)).resolves.toBe(page);
    expect(orders.listAllOrders).toHaveBeenCalledWith(query);
  });

  it('reads one order by id', async () => {
    orders.getOrderForStaff.mockResolvedValue({ ok: true, data: { id: 'order-1' } });

    await expect(controller.getOne('order-1')).resolves.toEqual({ id: 'order-1' });
    expect(orders.getOrderForStaff).toHaveBeenCalledWith('order-1');
  });

  it('turns a missing order into a 404 and logs with the order id', async () => {
    orders.getOrderForStaff.mockResolvedValue({
      ok: false,
      status: HttpStatus.NOT_FOUND,
      message: 'Order was not found.',
    });

    const failure = controller.getOne('order-1');

    await expect(failure).rejects.toThrow(HttpException);
    await expect(failure).rejects.toMatchObject({ status: HttpStatus.NOT_FOUND });
    expect(logger.error.mock.calls[0][0]).toMatchObject({ orderId: 'order-1' });
  });

  it('hands the actor, order and requested move to the service', async () => {
    orders.transitionOrder.mockResolvedValue({ ok: true, data: { id: 'order-1' } });

    await controller.transition(staff, 'order-1', {
      status: OrderStatus.CONFIRMED,
      note: 'Called',
    });

    expect(orders.transitionOrder).toHaveBeenCalledWith(staff, 'order-1', {
      status: OrderStatus.CONFIRMED,
      note: 'Called',
    });
  });

  it('declares the detail route as a uuid path beside the list', () => {
    const path = Reflect.getMetadata(
      PATH_METADATA,
      AdminOrderController.prototype.getOne,
    ) as string;
    expect(path).toBe(':id');
  });
});
