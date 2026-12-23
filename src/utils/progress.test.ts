import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateExamTotal,
  computeActivityBuckets,
  computeBadges,
  computeStudyStreak,
  getChapterProgress,
} from './progress';
import { toLocalDateKey } from './countdown';

test('getChapterProgress counts book-back and extra questions accurately', () => {
  const chapter = {
    id: 'phy-1',
    number: 1,
    title: 'Electrostatics',
    sections: [
      { id: 'mcq', label: 'MCQ', count: 5 },
      { id: 'short', label: 'Short', count: 3 },
    ],
  };
  const extras = [
    { id: 'e1', subject: 'physics' as const, chapterId: 'phy-1', name: 'Gauss law app', createdAt: 100 },
  ];
  const ticks = { done: { mcq_1: 1000, mcq_3: 2000, x_e1: 3000 } };
  const prog = getChapterProgress(chapter, extras, ticks);
  assert.equal(prog.done, 3);
  assert.equal(prog.total, 9);
  assert.equal(prog.percentage, 33);
});

test('computeActivityBuckets & computeStudyStreak categorize days properly', () => {
  const now = new Date('2026-12-22T12:00:00Z').getTime();
  const yest = now - 86400 * 1000;
  const twoDaysAgo = now - 2 * 86400 * 1000;
  const ticks = {
    'main-physics': {
      'phy-1': {
        done: {
          mcq_1: now,
          mcq_2: now,
          short_1: yest,
          short_2: twoDaysAgo,
        },
      },
    },
  };
  const buckets = computeActivityBuckets(ticks, now);
  assert.equal(buckets.today, 2);
  assert.equal(buckets.yesterday, 1);
  assert.equal(buckets.earlier, 1);
  assert.equal(buckets.total, 4);

  const streak = computeStudyStreak(buckets.byDate, [], now);
  assert.equal(streak, 3);

  const extraDate = toLocalDateKey(now - 5 * 86400 * 1000);
  const broken = computeStudyStreak({ [extraDate]: 2 }, [], now);
  assert.equal(broken, 0);
});

test('calculateExamTotal clamps marks to max per subject', () => {
  const total = calculateExamTotal(
    { tamil: 92, english: 95, maths: 120, physics: -5, chemistry: 88, cs: 98 },
    100
  );
  assert.equal(total, 92 + 95 + 100 + 0 + 88 + 98);
});

test('computeBadges unlocks earned milestones', () => {
  const badges = computeBadges({
    totalTicks: 52,
    streak: 3,
    totalFocusMinutes: 75,
    copiesCount: 1,
    examsCount: 0,
  });
  assert.equal(badges.find((b) => b.id === 'first-tick')?.unlocked, true);
  assert.equal(badges.find((b) => b.id === 'fifty-done')?.unlocked, true);
  assert.equal(badges.find((b) => b.id === 'two-hundred')?.unlocked, false);
  assert.equal(badges.find((b) => b.id === 'exam-logger')?.unlocked, false);
});
