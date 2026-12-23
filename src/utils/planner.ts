import type { StudyPlan } from '../types';
import { toLocalDateKey } from './countdown';

export interface OverduePlanItem {
  planId: string;
  planTitle: string;
  planDate: string;
  itemIndex: number;
  label: string;
}

export function findOverdueUnfinishedItems(
  plans: StudyPlan[],
  todayDateKey: string = toLocalDateKey()
): OverduePlanItem[] {
  const results: OverduePlanItem[] = [];
  for (const plan of plans) {
    if (plan.date >= todayDateKey) continue;
    plan.items.forEach((item, index) => {
      if (!item.done) {
        results.push({
          planId: plan.id,
          planTitle: plan.title,
          planDate: plan.date,
          itemIndex: index,
          label: item.label,
        });
      }
    });
  }
  return results;
}

export function movePlanItemToDate(
  plans: StudyPlan[],
  sourcePlanId: string,
  itemIndex: number,
  targetDate: string
): { updatedSource: StudyPlan | null; targetPlan: StudyPlan | null; isNewTarget: boolean } {
  const source = plans.find((p) => p.id === sourcePlanId);
  if (!source || !source.items[itemIndex]) {
    return { updatedSource: null, targetPlan: null, isNewTarget: false };
  }
  const movedItem = { ...source.items[itemIndex], done: false };
  const updatedSource: StudyPlan = {
    ...source,
    items: source.items.filter((_, idx) => idx !== itemIndex),
  };

  const existingTarget = plans.find(
    (p) => p.date === targetDate && p.id !== sourcePlanId && p.title === `Carried forward (${targetDate})`
  );

  if (existingTarget) {
    return {
      updatedSource,
      targetPlan: {
        ...existingTarget,
        subjects: Array.from(new Set([...existingTarget.subjects, movedItem.subject])),
        items: [...existingTarget.items, movedItem],
      },
      isNewTarget: false,
    };
  }

  return {
    updatedSource,
    targetPlan: {
      id: `plan-carry-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: targetDate,
      title: `Carried forward (${targetDate})`,
      subjects: [movedItem.subject],
      description: `Moved from ${source.title} (${source.date}).`,
      items: [movedItem],
      createdAt: Date.now(),
    },
    isNewTarget: true,
  };
}

export function formatReadableDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}
