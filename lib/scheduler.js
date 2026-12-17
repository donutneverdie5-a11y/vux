/**
 * Periodic Exam Scheduler (Node.js server-side).
 * Generates scheduled physics exams (rotating or fixed level) and optionally pulls fresh online exams.
 */

import { generateExam } from '../public/physics-engine.js';
import { fetchOnlineExam } from '../public/online-fetcher.js';
import { normalizeExamMetadata } from './store.js';

const ROTATION_LEVELS = ['cap2', 'cap3', 'daihoc'];

export async function runScheduledCycle(store, { manual = false } = {}) {
  const sched = store.data.schedule;
  const now = new Date();

  let targetLevel = sched.levelMode || 'rotate';
  if (targetLevel === 'rotate') {
    const idx = (sched.rotateIndex || 0) % ROTATION_LEVELS.length;
    targetLevel = ROTATION_LEVELS[idx];
    sched.rotateIndex = idx + 1;
  }

  const dateTag = now.toISOString().slice(0, 16).replace('T', ' ');
  const levelName =
    targetLevel === 'cap2' ? 'Cấp 2 (THCS)' : targetLevel === 'cap3' ? 'Cấp 3 (THPT)' : targetLevel === 'daihoc' ? 'Đại học' : 'Tổng hợp';

  const generatedRaw = generateExam({
    title: `Đề định kỳ ${levelName} · ${dateTag}`,
    level: targetLevel,
    topicId: 'all',
    format: sched.format || 'mixed',
    count: sched.questionCount || 10,
    source: manual ? 'Tự sinh định kỳ (Chạy tay)' : 'Tự sinh định kỳ (Tự động)',
    scheduleTag: `periodic_${now.toISOString()}`
  });

  const generated = store.addExam(
    normalizeExamMetadata(generatedRaw, {
      kind: 'practice',
      status: 'published',
      createdBy: null,
      createdByRole: 'system'
    })
  );
  const created = [generated];

  let onlineMessage = '';
  if (sched.includeOnlineFetch) {
    try {
      const onlineRaw = await fetchOnlineExam({
        sourceId: sched.onlineSourceId || 'vmlu-vi',
        level: targetLevel === 'all' ? 'all' : targetLevel,
        count: Math.min(10, sched.questionCount || 8),
        title: `Đề mạng định kỳ (${sched.onlineSourceId || 'vmlu-vi'}) · ${dateTag}`
      });
      const onlineExam = store.addExam(
        normalizeExamMetadata(onlineRaw, {
          kind: 'practice',
          status: 'published',
          createdBy: null,
          createdByRole: 'system'
        })
      );
      created.push(onlineExam);
      onlineMessage = ` + 1 đề lấy từ mạng (${onlineExam.questions.length} câu)`;
    } catch (err) {
      onlineMessage = ` (Lỗi lấy đề mạng: ${err.message})`;
    }
  }

  sched.lastRunAt = now.toISOString();
  const intervalMs = Math.max(1, Number(sched.intervalMinutes) || 1440) * 60_000;
  sched.nextRunAt = new Date(now.getTime() + intervalMs).toISOString();
  store.addLog(
    manual ? 'manual' : 'auto',
    `Đã tạo đề ${levelName} (${generated.questions.length} câu)${onlineMessage}.`
  );

  return { created, schedule: sched };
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

    const nowMs = Date.now();
    const nextMs = sched.nextRunAt ? Date.parse(sched.nextRunAt) : 0;
    if (!Number.isFinite(nextMs) || nowMs >= nextMs) {
      this.running = true;
      try {
        await runScheduledCycle(this.store, { manual: false });
      } catch (err) {
        this.store.addLog('error', `Lỗi chu kỳ định kỳ: ${err.message}`);
      } finally {
        this.running = false;
      }
    }
  }
}
