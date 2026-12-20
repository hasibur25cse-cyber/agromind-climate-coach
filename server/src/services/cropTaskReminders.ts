import { Farm } from '../models/Farm.js';
import { createNotification } from './notifications.js';
import { Notification } from '../models/Notification.js';
import { logger } from '../config/logger.js';

/**
 * Crop-task bell reminders.
 *
 * HONESTY: dates come ONLY from the farmer's own planned next task
 * (`farm.crops[].nextTask`, type + date the farmer entered in My Crops).
 * No agronomy date is derived or invented from crop stage. Generation is
 * on bell-fetch (on-login): tasks due within the next 3 days, today, or
 * up to 30 days overdue get exactly one notification per task identity
 * (farm + crop entry + type + date) via the notification dedupeKey, so
 * repeated fetches never duplicate and editing the date re-arms it.
 */

const TASK_LABEL_BN: Record<string, string> = {
  irrigation: 'সেচ',
  fertilizer: 'সার দেওয়া',
  pesticide: 'কীটনাশক/বালাইনাশক',
  observation: 'পর্যবেক্ষণ',
  other: 'পরিকল্পিত কাজ',
};

export const REMINDER_WINDOW_DAYS_AHEAD = 3;
export const REMINDER_WINDOW_DAYS_OVERDUE = 30;

export async function generateCropTaskReminders(
  userId: string,
  now: Date = new Date(),
): Promise<number> {
  try {
    const farms = await Farm.find({ owner: userId }).select('name crops').lean();
    const start = new Date(now.getTime() - REMINDER_WINDOW_DAYS_OVERDUE * 86_400_000);
    const end = new Date(now.getTime() + REMINDER_WINDOW_DAYS_AHEAD * 86_400_000);
    let created = 0;
    for (const farm of farms) {
      for (const crop of farm.crops ?? []) {
        const task = (crop as { nextTask?: { type: string; date: Date; note?: string } }).nextTask;
        if (!task?.date) continue;
        const date = new Date(task.date);
        if (Number.isNaN(date.getTime()) || date < start || date > end) continue;
        const dateStr = date.toISOString().slice(0, 10);
        const label = TASK_LABEL_BN[task.type] ?? TASK_LABEL_BN.other;
        const cropId = String((crop as { _id?: unknown })._id ?? crop.name);
        const dedupeKey = `crop-task:${userId}:${String(farm._id)}:${cropId}:${task.type}:${dateStr}`;
        if (await Notification.exists({ dedupeKey })) continue;
        const doc = await createNotification({
          audience: 'user',
          userId,
          type: 'crop_task',
          title: `কাজের রিমাইন্ডার: ${crop.name} — ${label}`,
          body:
            `আপনার নিজের পরিকল্পনা অনুযায়ী ${farm.name} খামারে ${crop.name} ফসলের ` +
            `${label} কাজের তারিখ ${dateStr}।` +
            (task.note ? ` নোট: ${task.note}` : ''),
          link: `/app/farms/${String(farm._id)}/crops/${cropId}`,
          dedupeKey,
        });
        if (doc) created += 1;
      }
    }
    return created;
  } catch (error) {
    logger.warn({ err: error }, 'Crop-task reminder generation failed');
    return 0;
  }
}
