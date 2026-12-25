import test from 'node:test';
import assert from 'node:assert/strict';
import seedData from '../data/seed-data.json';
import type { ExamRecord, ExtraQuestion, SeedData } from '../types';
import {
  buildAllSubjectsAnalytics,
  buildExamTrendData,
  buildSubjectDetailAnalytics,
} from './subjectAnalytics';

const SEED = seedData as SeedData;
const NOW_MS = new Date('2027-01-01T00:00:00+05:30').getTime();

test('Chemistry has exactly 15 chapters with only Choose The Correct Answer and Answer The Following Questions', () => {
  const chem = SEED.subjects.find((s) => s.id === 'chemistry');
  assert.ok(chem, 'Chemistry subject should exist');
  assert.equal(chem.chapters.length, 15);

  const expectedCounts = [
    [24, 16],
    [18, 18],
    [18, 23],
    [19, 27],
    [20, 25],
    [23, 24],
    [25, 30],
    [23, 27],
    [25, 27],
    [20, 24],
    [22, 25],
    [24, 15],
    [25, 18],
    [25, 20],
    [15, 17],
  ];

  let mcqSum = 0;
  let shortSum = 0;

  chem.chapters.forEach((ch, idx) => {
    assert.equal(ch.sections.length, 2, `Chapter ${ch.number} must have only 2 sections`);
    assert.equal(ch.sections[0].id, 'mcq');
    assert.equal(ch.sections[0].label, 'Choose The Correct Answer');
    assert.equal(ch.sections[0].count, expectedCounts[idx][0]);
    assert.equal(ch.sections[1].id, 'short');
    assert.equal(ch.sections[1].label, 'Answer The Following Questions');
    assert.equal(ch.sections[1].count, expectedCounts[idx][1]);

    mcqSum += ch.sections[0].count;
    shortSum += ch.sections[1].count;
  });

  assert.equal(mcqSum, 326);
  assert.equal(shortSum, 336);
  assert.equal(mcqSum + shortSum, 662);
});

test('buildSubjectDetailAnalytics aggregates Chemistry ticks and sections accurately', () => {
  const chem = SEED.subjects.find((s) => s.id === 'chemistry')!;
  const ticks = {
    'che-1': {
      done: {
        mcq_1: NOW_MS,
        mcq_2: NOW_MS,
        short_1: NOW_MS,
        // Legacy removed section key should be ignored cleanly
        long_1: NOW_MS,
        numerical_1: NOW_MS,
      },
    },
    'che-15': {
      done: Object.fromEntries([
        ...Array.from({ length: 15 }, (_, i) => [`mcq_${i + 1}`, NOW_MS]),
        ...Array.from({ length: 17 }, (_, i) => [`short_${i + 1}`, NOW_MS]),
      ]),
    },
  };

  const detail = buildSubjectDetailAnalytics(chem, [], ticks, {}, undefined, NOW_MS);
  assert.equal(detail.total, 662);
  assert.equal(detail.done, 35); // 3 in ch-1 + 32 in ch-15
  assert.equal(detail.remaining, 627);
  assert.equal(detail.sections.length, 2);
  assert.equal(detail.sections[0].label, 'Choose The Correct Answer');
  assert.equal(detail.sections[0].done, 17);
  assert.equal(detail.sections[0].total, 326);
  assert.equal(detail.sections[1].label, 'Answer The Following Questions');
  assert.equal(detail.sections[1].done, 18);
  assert.equal(detail.sections[1].total, 336);
  assert.equal(detail.statusCounts.completed, 1);
  assert.equal(detail.statusCounts.inProgress, 1);
  assert.equal(detail.statusCounts.notStarted, 13);
  assert.equal(detail.strongestChapter?.id, 'che-15');
  assert.equal(detail.focusChapter?.id, 'che-7');
});

test('buildSubjectDetailAnalytics supports custom copy filtering and extra builder questions', () => {
  const tamil = SEED.subjects.find((s) => s.id === 'tamil')!;
  const extras: ExtraQuestion[] = [
    { id: 'e1', subject: 'tamil', chapterId: tamil.chapters[0].id, name: 'Q1', createdAt: NOW_MS },
    { id: 'e2', subject: 'tamil', chapterId: tamil.chapters[0].id, name: 'Q2', createdAt: NOW_MS },
    { id: 'e3', subject: 'tamil', chapterId: tamil.chapters[1].id, name: 'Q3', createdAt: NOW_MS },
  ];
  const ticks = {
    [tamil.chapters[0].id]: {
      done: { x_e1: NOW_MS },
    },
  };

  const filtered = buildSubjectDetailAnalytics(
    tamil,
    extras,
    ticks,
    {},
    [tamil.chapters[0].id],
    NOW_MS
  );
  assert.equal(filtered.chapters.length, 1);
  assert.equal(filtered.total, 2);
  assert.equal(filtered.done, 1);
  assert.equal(filtered.percentage, 50);
  assert.equal(filtered.sections.length, 1);
  assert.equal(filtered.sections[0].label, 'Added Questions');
});

test('buildAllSubjectsAnalytics tracks all TN Class 12 subjects and excludes Maths coming soon from totals', () => {
  const ticksByCopy = {
    'main-chemistry': {
      'che-1': { done: { mcq_1: NOW_MS, mcq_2: NOW_MS, mcq_3: NOW_MS, mcq_4: NOW_MS } },
    },
  };
  const summary = buildAllSubjectsAnalytics(SEED.subjects, [], ticksByCopy, {}, NOW_MS);
  assert.equal(summary.subjects.length, 6);
  assert.equal(summary.activeSubjects.length, 5);
  assert.equal(summary.totalDone, 4);

  const chemRow = summary.subjects.find((s) => s.id === 'chemistry')!;
  assert.equal(chemRow.total, 662);
  assert.equal(chemRow.done, 4);

  const mathsRow = summary.subjects.find((s) => s.id === 'maths')!;
  assert.equal(mathsRow.comingSoon, true);
  assert.equal(mathsRow.total, 0);

  assert.equal(summary.mostProgressed?.id, 'chemistry');
  assert.equal(summary.nextExam?.id, 'tamil');
});

test('buildExamTrendData sorts records chronologically and clamps percentages', () => {
  const exams: ExamRecord[] = [
    {
      id: 'ex-2',
      name: 'Half Yearly',
      month: '2026-12',
      max: 100,
      marks: { tamil: 90, english: 88, maths: 95, physics: 92, chemistry: 96, cs: 98 },
      total: 559,
      createdAt: 200,
    },
    {
      id: 'ex-1',
      name: 'Quarterly Exam',
      month: '2026-09',
      max: 100,
      marks: { tamil: 80, english: 82, maths: 85, physics: 78, chemistry: 88, cs: 90 },
      total: 503,
      createdAt: 100,
    },
  ];

  const trend = buildExamTrendData(exams);
  assert.equal(trend.length, 2);
  assert.equal(trend[0].id, 'ex-1');
  assert.equal(trend[1].id, 'ex-2');
  assert.equal(trend[0].chemistryPct, 88);
  assert.equal(trend[1].chemistryPct, 96);
  assert.equal(trend[1].overallPct, 93.2);
});
