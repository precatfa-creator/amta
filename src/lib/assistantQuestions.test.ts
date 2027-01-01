import test from 'node:test';
import assert from 'node:assert/strict';
import type { AppSettings, ScheduleItem } from '../types';
import { answerSuggestedQuestion, getSuggestedQuestions } from './assistantQuestions';
import { parseNaturalInput } from './nlp';

const NOW = new Date('2027-01-04T08:00:00Z'); // Monday, 10:00 in Tripoli
const TZ = 'Africa/Tripoli';

const settings = (language: 'en' | 'ar') =>
  ({
    language,
    timezone: TZ,
    workingHours: { workingDays: [0, 1, 2, 3, 4, 5, 6], startTime: '09:00', endTime: '17:00' },
  }) as AppSettings;

const item = (partial: Partial<ScheduleItem>): ScheduleItem =>
  ({
    id: partial.title,
    type: 'task',
    category: 'work',
    priority: 'normal',
    status: 'scheduled',
    date: null,
    startTime: null,
    durationMinutes: 60,
    allDay: false,
    reminders: [],
    recurrence: { frequency: 'none', interval: 1 },
    ...partial,
  }) as ScheduleItem;

const items = [
  item({ title: 'Lunch talk', type: 'appointment', date: '2027-01-05', startTime: '12:30' }),
  item({ title: 'Old sync', type: 'meeting', date: '2027-01-04', startTime: '08:00' }),
  item({ title: 'Design sync', type: 'meeting', date: '2027-01-06', startTime: '11:00', person: 'Lina' }),
  item({ title: 'Send contract', type: 'commitment', person: 'Sara' }),
  item({ title: 'Send photos', type: 'commitment', person: 'Sara', date: '2027-01-07' }),
  item({ title: 'Share notes', type: 'commitment', person: 'Karim' }),
  item({ title: 'Done promise', type: 'commitment', person: 'Sara', status: 'completed' }),
  item({ title: 'Check venue', type: 'followup', date: '2027-01-04' }),
  item({ title: 'Later call', type: 'call', date: '2027-01-09' }),
];
const answer = (id: Parameters<typeof answerSuggestedQuestion>[0], list = items, lang: 'en' | 'ar' = 'en') =>
  answerSuggestedQuestion(id, list, settings(lang), NOW);

test('noon question reports the overlapping item, or confirms the hour is free', () => {
  assert.match(answer('freeAtNoon'), /No, you are busy[^]*Lunch talk/);
  assert.match(answer('freeAtNoon', []), /Yes, you are free/);
});

test('next meeting skips the one already over', () => {
  const reply = answer('nextMeeting');
  assert.match(reply, /Design sync/);
  assert.doesNotMatch(reply, /Old sync/);
});

test('promise question names the person owed most and lists only open promises', () => {
  const question = getSuggestedQuestions(items, 'en').find((q) => q.id === 'promisedTo');
  assert.equal(question?.text, 'What have I promised Sara?');
  const reply = answer('promisedTo');
  assert.match(reply, /Send contract/);
  assert.match(reply, /Send photos/);
  assert.doesNotMatch(reply, /Done promise|Share notes/);
  assert.ok(getSuggestedQuestions([], 'en').some((q) => q.id === 'openPromises'));
});

test('follow-ups due today come without later ones', () => {
  assert.match(answer('followUp'), /Check venue/);
  assert.doesNotMatch(answer('followUp'), /Later call/);
});

test('free hour stays clear of booked time', () => {
  assert.match(answer('freeHour'), /9:00 AM – 12:30 PM[^]*1:30 PM – 5:00 PM/);
});

test('formal Arabic dates and times are understood', () => {
  const parse = (text: string) => parseNaturalInput(text, TZ, NOW);
  for (const tomorrow of ['غداً', 'غدًا', 'غدا', 'بكرة']) {
    const res = parse(`اجتماع مع أحمد ${tomorrow} الساعة 12`);
    assert.equal(res.date, '2027-01-05', tomorrow);
    assert.equal(res.startTime, '12:00');
    assert.equal(res.person, 'أحمد');
    assert.doesNotMatch(res.title, /غد|ً|بكرة/);
  }
  assert.equal(parse('تقرير بعد غدٍ').date, '2027-01-06');
  assert.equal(parse('اتصال غداً الساعة 9 مساءً').startTime, '21:00');
  assert.equal(parse('اتصال غداً الساعة 9 مساءً').title, 'اتصال');
  assert.equal(parse('موعد غداً الساعة 1 ظهراً').startTime, '13:00');
  assert.equal(parse('موعد الساعة 4 مع أحمد').title, 'موعد مع أحمد');
});

test('lunch is not read as tomorrow', () => {
  const res = parseNaturalInput('غداء مع سارة', TZ, NOW);
  assert.notEqual(res.date, '2027-01-05');
  assert.match(res.title, /غداء/);
});
