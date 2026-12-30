import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import { createImageStorage } from './image-storage.factory';
import { ImageStorage } from './image-storage.port';

/** Global because health reports on it as well as the features that store pictures. */
@Global()
@Module({
  providers: [
    { provide: ImageStorage, inject: [ConfigService, PinoLogger], useFactory: createImageStorage },
  ],
  exports: [ImageStorage],
})
export class StorageModule {}
