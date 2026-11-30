import { ChallengeProgress } from '../types/game';

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  icon: string;
  isUnlocked: (progress: Record<string, ChallengeProgress>) => boolean;
}

export const ACHIEVEMENT_BADGES: AchievementBadge[] = [
  {
    id: 'badge-first-solve',
    title: 'First Bug Squashed',
    description: 'Complete your very first Python coding challenge.',
    icon: '🐞',
    isUnlocked: (progress) =>
      Object.values(progress).some((p) => p.completed),
  },
  {
    id: 'badge-hint-free',
    title: 'Hint-Free Hero',
    description: 'Earn 3 stars on at least 5 challenges without using any hints.',
    icon: '⭐',
    isUnlocked: (progress) =>
      Object.values(progress).filter((p) => p.completed && p.stars === 3)
        .length >= 5,
  },
  {
    id: 'badge-world-1',
    title: 'Python Basics Champion',
    description: 'Complete the 4 starter challenges in World 1: Python Basics.',
    icon: '💻',
    isUnlocked: (progress) =>
      ['ch-01', 'ch-02', 'ch-03', 'ch-04'].every(
        (id) => progress[id]?.completed
      ),
  },
  {
    id: 'badge-variables-input',
    title: 'Data & Input Detective',
    description: 'Complete at least 8 challenges across Variables & Input.',
    icon: '🔍',
    isUnlocked: (progress) =>
      [
        'ch-05',
        'ch-06',
        'ch-07',
        'ch-08',
        'ch-09',
        'ch-10',
        'ch-11',
        'ch-12',
        'ch-31',
        'ch-32',
        'ch-33',
        'ch-37',
        'ch-38',
        'ch-40',
      ].filter((id) => progress[id]?.completed).length >= 8,
  },
  {
    id: 'badge-decisions',
    title: 'Decision Dungeon Knight',
    description: 'Conquer at least 5 conditional challenges in World 5: Decision Dungeon.',
    icon: '🛡️',
    isUnlocked: (progress) =>
      [
        'ch-17',
        'ch-18',
        'ch-19',
        'ch-20',
        'ch-21',
        'ch-49',
        'ch-50',
        'ch-51',
        'ch-52',
        'ch-53',
        'ch-54',
      ].filter((id) => progress[id]?.completed).length >= 5,
  },
  {
    id: 'badge-loops',
    title: 'Loop Lab Scientist',
    description: 'Complete at least 5 for-loop challenges in World 6: Loop Laboratory.',
    icon: '🔁',
    isUnlocked: (progress) =>
      [
        'ch-22',
        'ch-23',
        'ch-24',
        'ch-25',
        'ch-26',
        'ch-43',
        'ch-55',
        'ch-56',
        'ch-57',
        'ch-58',
        'ch-59',
        'ch-60',
      ].filter((id) => progress[id]?.completed).length >= 5,
  },
  {
    id: 'badge-while-loops',
    title: 'While Loop Wizard',
    description: 'Master while loops, counter updates, break and random.randint() in World 8.',
    icon: '⚡',
    isUnlocked: (progress) =>
      ['ch-47', 'ch-61', 'ch-62', 'ch-63', 'ch-64', 'ch-65', 'ch-66'].filter(
        (id) => progress[id]?.completed
      ).length >= 4,
  },
  {
    id: 'badge-calculators',
    title: 'Calculator & Currency Pro',
    description: 'Complete the GBP-to-EUR Currency Converter and Calculator challenges in World 9.',
    icon: '💷',
    isUnlocked: (progress) =>
      ['ch-67', 'ch-68', 'ch-69', 'ch-70'].every(
        (id) => progress[id]?.completed
      ),
  },
  {
    id: 'badge-robot',
    title: 'Robo-Py Commander',
    description: 'Guide Robo-Py safely through the laser grid in Challenge #27.',
    icon: '🤖',
    isUnlocked: (progress) => Boolean(progress['ch-27']?.completed),
  },
  {
    id: 'badge-grandmaster',
    title: 'Python Arena Grandmaster',
    description: 'Complete at least 30 challenges across the Python Battle Arena!',
    icon: '🏆',
    isUnlocked: (progress) =>
      Object.values(progress).filter((p) => p.completed).length >= 30,
  },
];
