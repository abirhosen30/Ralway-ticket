import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import mongoose from 'mongoose';
import { APP_ENV, AppEnv } from '../config/env.schema';
import { ReadinessProbe } from '../health/health.service';
import { getOrCreateMongoConnection } from './mongo-connection';

@Injectable()
export class MongooseService implements ReadinessProbe, OnModuleInit, OnModuleDestroy {
  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  async onModuleInit(): Promise<void> {
    if (this.env.NODE_ENV === 'test') {
      return;
    }
    await this.connect();
  }

  getMongoose(): typeof mongoose {
    return mongoose;
  }

  async connect(): Promise<typeof mongoose> {
    await getOrCreateMongoConnection(mongoose, {
      uri: this.env.MONGODB_URI,
      dbName: this.env.MONGODB_DB_NAME,
      isProduction: this.env.NODE_ENV === 'production',
    });
    return mongoose;
  }

  async ping(): Promise<boolean> {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return false;
    }
    const result = await mongoose.connection.db.admin().ping();
    return Boolean(result && result['ok'] === 1);
  }

  async onModuleDestroy(): Promise<void> {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}
