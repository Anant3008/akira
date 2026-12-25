import { z } from 'zod';

export const browserRequestSchema = z.strictObject({
  action: z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/), method: z.enum(['GET','POST']),
  path: z.string().max(300).regex(/^\/(?!\/)[^?#\s]*$/),
});
export const cursorSampleSchema = z.object({ timeMs:z.number().nonnegative(),x:z.number(),y:z.number(),action:z.enum(['move','click']) });
export const browserExchangeSchema = browserRequestSchema.extend({
  startedMs:z.number().nonnegative(),completedMs:z.number().nonnegative(),status:z.number().int(),
  body:z.record(z.string(),z.union([z.string(),z.number(),z.boolean()])).nullable(),
  identifiers:z.record(z.string(),z.union([z.string(),z.number()])),
});
