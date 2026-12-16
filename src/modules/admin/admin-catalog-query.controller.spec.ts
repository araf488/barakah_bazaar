import { HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { MetadataKeys } from '../../common/constants/app.constants';
import { UserRole } from '../../infra/prisma/prisma-client';
import { AdminCatalogQueryController } from './admin-catalog-query.controller';
import { AdminCatalogQueryService } from './admin-catalog-query.service';
import { AdminProductQueryDto } from './dto/admin-catalog-query.dto';

describe('AdminCatalogQueryController', () => {
  let queries: { listProducts: jest.Mock; getProduct: jest.Mock; listCategories: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let controller: AdminCatalogQueryController;

  beforeEach(() => {
    queries = { listProducts: jest.fn(), getProduct: jest.fn(), listCategories: jest.fn() };
    logger = createMockLogger();
    controller = new AdminCatalogQueryController(
      queries as unknown as AdminCatalogQueryService,
      logger,
    );
  });

  it('has the catalog write side’s roles: super admin and marketing', () => {
    expect(new Reflector().get(MetadataKeys.Roles, AdminCatalogQueryController)).toEqual([
      UserRole.SUPER_ADMIN,
      UserRole.MARKETING,
    ]);
  });

  it('passes the list query through', async () => {
    const page = { items: [], meta: {} };
    queries.listProducts.mockResolvedValue({ ok: true, data: page });
    const query = Object.assign(new AdminProductQueryDto(), { search: 'ajwa' });

    await expect(controller.listProducts(query)).resolves.toBe(page);
    expect(queries.listProducts).toHaveBeenCalledWith(query);
  });

  it('reads one product, and turns a missing one into a 404 logged with its id', async () => {
    queries.getProduct.mockResolvedValueOnce({ ok: true, data: { id: 'p1' } });
    await expect(controller.getProduct('p1')).resolves.toEqual({ id: 'p1' });

    queries.getProduct.mockResolvedValueOnce({
      ok: false,
      status: HttpStatus.NOT_FOUND,
      message: 'Product was not found.',
    });
    await expect(controller.getProduct('p2')).rejects.toThrow(HttpException);
    expect(logger.error.mock.calls[0][0]).toMatchObject({ productId: 'p2' });
  });

  it('lists the categories', async () => {
    queries.listCategories.mockResolvedValue({ ok: true, data: [] });

    await expect(controller.listCategories()).resolves.toEqual([]);
  });
});
