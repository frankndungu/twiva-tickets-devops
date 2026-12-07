import 'dotenv/config';
import { DataSource } from 'typeorm';

const dataSource = new DataSource({
  type: 'postgres',

  host: process.env.POSTGRES_HOST,
  port: Number(process.env.POSTGRES_PORT ?? 5433),
  username: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  database: process.env.POSTGRES_DB,

  entities: ['src/**/*.entity{.ts,.js}'],

  migrations: ['src/database/migrations/*{.ts,.js}'],

  migrationsTableName: 'migrations',

  synchronize: false,

  logging: process.env.NODE_ENV === 'development',
});

export default dataSource;
