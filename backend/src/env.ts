import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const EnvSchema = z.object({
  PORT: z.coerce.number().default(3000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  TIMEZONE: z.string().default('Europe/Amsterdam'),
  JWT_SECRET: z.string().min(1).default('change-me'),
  ALLOW_EARLY_COMPLETE: z.coerce.boolean().default(false)
});

export const env = EnvSchema.parse(process.env);
