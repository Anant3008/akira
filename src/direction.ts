import { z } from 'zod';
import { cursorOptionsSchema } from './presentation-cursor.js';
import { systemOptionsSchema } from './backend-timeline.js';

const color = z.string().regex(/^#(?:[\da-fA-F]{3}|[\da-fA-F]{4}|[\da-fA-F]{6}|[\da-fA-F]{8})$/);
const unit = z.number().min(0).max(1);
export const cameraKeyframeSchema = z.strictObject({
  timeSeconds: z.number().min(0).max(120), x: unit, y: unit, zoom: z.number().min(1).max(2.2),
});
const placement = {
  x: unit, y: unit, width: unit, height: unit,
  opacity: unit.default(1), rotation: z.number().min(-30).max(30).default(0),
  keyframes: z.array(z.strictObject({ timeSeconds: z.number().min(0).max(120),
    x: unit, y: unit, scale: z.number().min(0.1).max(3).default(1), opacity: unit.default(1),
  })).min(1).max(24).optional(),
  startSeconds: z.number().min(0).max(120).default(0),
  endSeconds: z.number().min(0).max(120).optional(),
};
export const layerSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text'), ...placement, text: z.string().min(1).max(240),
    fontSize: z.number().min(14).max(150).default(32), color: color.optional(),
    weight: z.number().int().min(100).max(900).default(600), background: color.optional(),
  }),
  z.strictObject({ type: z.literal('shape'), ...placement, color,
    radius: z.number().min(0).max(100).default(0),
  }),
  z.strictObject({ type: z.literal('media'), ...placement, artifactId: z.uuid(),
    radius: z.number().min(0).max(100).default(16),
  }),
]);
export const directionSchema = z.strictObject({
  style: z.enum(['evidence', 'product', 'system']).default('product'),
  showArchitecture: z.boolean().default(false),
  cursor: cursorOptionsSchema.optional(),
  system: systemOptionsSchema.optional(),
  allowShorterScenes: z.boolean().optional(),
  fitRecordedDuration: z.boolean().default(true),
  theme: z.strictObject({
    surface: color.default('#ffffff'), background: color.default('#eaf2ef'), foreground: color.default('#173e36'),
    accent: color.default('#2e7767'), muted: color.default('#59756c'),
    fontFamily: z.string().max(150).default('Arial, sans-serif'),
    displayFamily: z.string().max(150).default('Georgia, serif'),
  }).prefault({}),
  openingTitle: z.string().min(1).max(120).optional(),
  openingDetail: z.string().max(240).optional(),
  closingTitle: z.string().min(1).max(120).optional(),
  closingDetail: z.string().max(240).optional(),
  effects: z.array(z.strictObject({ artifactId: z.uuid(), atSeconds: z.number().min(0).max(120),
    startSeconds: z.number().min(0).max(180).default(0), durationSeconds: z.number().positive().max(180), volume: unit.default(0.35),
  })).max(96).optional(),
  audio: z.strictObject({ artifactId: z.uuid(), volume: unit.default(0.35) }).optional(),
});
export type DemoDirection = z.infer<typeof directionSchema>;

export function validateKeyframeTimes(frames: { timeSeconds: number }[] | undefined, duration: number) {
  if (frames?.some((frame, index) => frame.timeSeconds > duration ||
      (index > 0 && frame.timeSeconds <= frames[index - 1].timeSeconds))) {
    throw new Error('Keyframes must be in increasing time order within the shot.');
  }
}
