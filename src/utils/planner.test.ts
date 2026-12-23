import test from 'node:test';
import assert from 'node:assert/strict';
import { findOverdueUnfinishedItems, movePlanItemToDate } from './planner';
import type { StudyPlan } from '../types';

test('findOverdueUnfinishedItems returns only incomplete items before today', () => {
  const plans: StudyPlan[] = [
    {
      id: 'p1',
      date: '2026-12-20',
      title: 'Old plan',
      subjects: ['physics'],
      description: '',
      createdAt: 1,
      items: [
        { subject: 'physics', chapterId: 'phy-1', key: 'mcq_1', label: 'Phy Ch 1 Q1', done: true },
        { subject: 'physics', chapterId: 'phy-1', key: 'mcq_2', label: 'Phy Ch 1 Q2', done: false },
      ],
    },
    {
      id: 'p2',
      date: '2026-12-22',
      title: 'Today plan',
      subjects: ['cs'],
      description: '',
      createdAt: 2,
      items: [
        { subject: 'cs', chapterId: 'cs-1', key: 'mcq_1', label: 'CS Ch 1 Q1', done: false },
      ],
    },
  ];
  const overdue = findOverdueUnfinishedItems(plans, '2026-12-22');
  assert.equal(overdue.length, 1);
  assert.equal(overdue[0].label, 'Phy Ch 1 Q2');
});

test('movePlanItemToDate moves an item cleanly to target date', () => {
  const plans: StudyPlan[] = [
    {
      id: 'p1',
      date: '2026-12-20',
      title: 'Old plan',
      subjects: ['physics'],
      description: '',
      createdAt: 1,
      items: [
        { subject: 'physics', chapterId: 'phy-1', key: 'mcq_2', label: 'Phy Ch 1 Q2', done: false },
      ],
    },
  ];
  const { updatedSource, targetPlan, isNewTarget } = movePlanItemToDate(plans, 'p1', 0, '2026-12-22');
  assert.equal(updatedSource?.items.length, 0);
  assert.equal(isNewTarget, true);
  assert.equal(targetPlan?.date, '2026-12-22');
  assert.equal(targetPlan?.items.length, 1);
  assert.equal(targetPlan?.items[0].key, 'mcq_2');
});
