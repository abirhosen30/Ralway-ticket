import { Module } from '@nestjs/common';
import { AdminModule } from './modules/admin/admin.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { IdentityModule } from './modules/identity/identity.module';
import { OperatorsModule } from './modules/operators/operators.module';
import { PlatformModule } from './modules/platform/platform.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SchedulingModule } from './modules/scheduling/scheduling.module';

@Module({
  imports: [
    PlatformModule,
    IdentityModule,
    OperatorsModule,
    CatalogModule,
    SchedulingModule,
    BookingsModule,
    AdminModule,
    ReportsModule,
  ],
})
export class AppModule {}
