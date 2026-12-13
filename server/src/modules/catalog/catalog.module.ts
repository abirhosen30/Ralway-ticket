import { Module } from '@nestjs/common';
import { MongooseService } from '../platform/database/mongoose.service';
import { CatalogController } from './api/catalog.controller';
import { CATALOG_STORE, CatalogService } from './application/catalog.service';
import { MongoCatalogAdapter } from './infrastructure/mongo-catalog.adapter';

@Module({
  controllers: [CatalogController],
  providers: [
    {
      provide: CATALOG_STORE,
      useFactory: (mongooseService: MongooseService) =>
        new MongoCatalogAdapter(mongooseService.getMongoose()),
      inject: [MongooseService],
    },
    CatalogService,
  ],
  exports: [CatalogService, CATALOG_STORE],
})
export class CatalogModule {}
