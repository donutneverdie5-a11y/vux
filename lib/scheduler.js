/**
 * Periodic Exam Scheduler (Node.js server-side).
 * Ensures at least MIN_DAILY_EXAMS (5) diverse physics exams are created every day (UTC+7)
 * and optionally pulls fresh online exams.
 */

import {
  MIN_DAILY_EXAMS,
  clampDailyScheduleConfig,
  countDailyGeneratedExams,
  generateDailyExamBatch,
  getVietnamDateKey
} from '../public/physics-engine.js';
import { fetchOnlineExam } from '../public/online-fetcher.js';
import { normalizeExamMetadata } from './store.js';

export async function runScheduledCycle(store, { manual = false, quotaOnly = false, now = new Date() } = {}) {
  const sched = store.data.schedule;
  const rawDate = now instanceof Date ? now : new Date(now);
  const dNow = Number.isFinite(rawDate.getTime()) ? rawDate : new Date();
  const dateKey = getVietnamDateKey(dNow);

  const { minDailyExams, examsPerRun, intervalMinutes } = clampDailyScheduleConfig(sched);
  sched.minDailyExams = minDailyExams;
  sched.examsPerRun = examsPerRun;
  sched.intervalMinutes = intervalMinutes;

  const existingDailyCount = countDailyGeneratedExams(store.data.exams, dateKey);
  const neededForQuota = Math.max(0, minDailyExams - existingDailyCount);
  if (quotaOnly && neededForQuota <= 0) {
    return { created: [], schedule: sched, todayCount: existingDailyCount, dateKey };
  }

  const targetCount = quotaOnly ? neededForQuota : Math.max(examsPerRun, neededForQuota);
  const batch = generateDailyExamBatch({
    count: targetCount,
    schedule: sched,
    now: dNow,
    source: manual ? 'Tự sinh định kỳ (Chạy tay)' : 'Tự sinh định kỳ (Hàng ngày)',
    existingDailyCount
  });

  const created = batch.exams.map((raw) =>
    normalizeExamMetadata(raw, {
      kind: 'practice',
      status: 'published',
      createdBy: null,
      createdByRole: 'system'
    })
  );
  store.data.exams.unshift(...created);

  let onlineMessage = '';
  if (sched.includeOnlineFetch) {
    try {
      const onlineLevel =
        sched.levelMode === 'cap2' || sched.levelMode === 'cap3' || sched.levelMode === 'daihoc'
          ? sched.levelMode
          : 'all';
      const onlineRaw = await fetchOnlineExam({
        sourceId: sched.onlineSourceId || 'vmlu-vi',
        level: onlineLevel,
        count: Math.min(10, sched.questionCount || 8),
        title: `Đề mạng định kỳ (${sched.onlineSourceId || 'vmlu-vi'}) · ${dateKey}`
      });
      const onlineExam = normalizeExamMetadata(
        {
          ...onlineRaw,
          dailyDateKey: dateKey
        },
        {
          kind: 'practice',
          status: 'published',
          createdBy: null,
          createdByRole: 'system'
        }
      );
      store.data.exams.unshift(onlineExam);
      created.push(onlineExam);
      onlineMessage = ` + 1 đề lấy từ mạng (${onlineExam.questions.length} câu)`;
    } catch (err) {
      onlineMessage = ` (Lỗi lấy đề mạng: ${err.message})`;
    }
  }

  sched.rotateIndex = batch.nextRotateIndex;
  sched.lastRunAt = dNow.toISOString();
  sched.lastDailyQuotaDate = dateKey;
  sched.nextRunAt = new Date(dNow.getTime() + intervalMinutes * 60_000).toISOString();

  const afterCount = countDailyGeneratedExams(store.data.exams, dateKey);
  store.addLog(
    manual ? 'manual' : 'auto',
    `Đã tạo ${batch.exams.length} đề mới ngày ${dateKey} (tiến độ hôm nay: ${afterCount}/${minDailyExams || MIN_DAILY_EXAMS} đề)${onlineMessage}.`
  );

  return { created, schedule: sched, todayCount: afterCount, dateKey };
}

export class PeriodicScheduler {
  constructor(store, checkMs = 30_000) {
    this.store = store;
    this.checkMs = checkMs;
    this.timer = null;
    this.running = false;
  }

  start() {
    if (this.timer) return;
    this.checkAndRun();
    this.timer = setInterval(() => {
      this.checkAndRun();
    }, this.checkMs);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async checkAndRun() {
    if (this.running) return;
    const sched = this.store.data.schedule;
    if (!sched.enabled) return;

    const now = new Date();
    const nowMs = now.getTime();
    const nextMs = sched.nextRunAt ? Date.parse(sched.nextRunAt) : 0;
    const dueByInterval = !Number.isFinite(nextMs) || nowMs >= nextMs;

    const { minDailyExams } = clampDailyScheduleConfig(sched);
    const todayCount = countDailyGeneratedExams(this.store.data.exams, getVietnamDateKey(now));
    const dueByDailyQuota = todayCount < minDailyExams;

    if (dueByInterval || dueByDailyQuota) {
      this.running = true;
      try {
        await runScheduledCycle(this.store, {
          manual: false,
          quotaOnly: !dueByInterval && dueByDailyQuota,
          now
        });
      } catch (err) {
        this.store.addLog('error', `Lỗi chu kỳ định kỳ: ${err.message}`);
      } finally {
        this.running = false;
      }
    }
  }
}
