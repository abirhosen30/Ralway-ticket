/**
 * Serverless-safe MongoDB connection cache interface (ADR-0009, ADR-0004).
 * Reuses a single connection promise across warm invocations.
 * autoIndex must remain false in production.
 */
export interface MongooseLike {
  connect(uri: string, options: Record<string, unknown>): Promise<unknown>;
  connection: {
    readyState: number;
    db?: {
      admin(): {
        ping(): Promise<unknown>;
      };
    };
  };
}

export interface MongoConnectionOptions {
  readonly uri: string;
  readonly dbName: string;
  readonly isProduction: boolean;
  readonly maxPoolSize?: number;
}

let cachedConnectionPromise: Promise<unknown> | null = null;

export async function getOrCreateMongoConnection(
  mongoose: MongooseLike,
  options: MongoConnectionOptions,
): Promise<unknown> {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  if (!cachedConnectionPromise) {
    cachedConnectionPromise = mongoose.connect(options.uri, {
      dbName: options.dbName,
      autoIndex: !options.isProduction,
      maxPoolSize: options.maxPoolSize ?? 10,
      serverSelectionTimeoutMS: 5000,
    });
  }
  try {
    await cachedConnectionPromise;
    return mongoose.connection;
  } catch (error) {
    cachedConnectionPromise = null;
    throw error;
  }
}

export function resetMongoConnectionCacheForTests(): void {
  cachedConnectionPromise = null;
}
