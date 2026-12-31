import type { Language } from '../types';

export type DayPeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export interface GreetingContext {
  minutesOfDay: number;
  weekday: number; // 0=Sun..6=Sat
  isToday: boolean;
  isWeekend: boolean;
  scheduledCount: number;
  overdueCount: number;
  lang: Language;
  seed?: number;
}

const EN_GREETINGS: Record<DayPeriod, string[]> = {
  morning: [
    'Rise and shine — your calendar awaits its verdict.',
    'Fresh coffee, clean slate. Let’s make today behave.',
    'Before the inbox ambushes you, here’s the lay of the land.',
    'Early hours, sharp instincts. Spend them on what actually moves the needle.',
    'Another day, another opportunity to keep every promise you make.',
    'Good to see you awake before your deadlines.',
    'Morning debrief: fewer surprises, better timing.',
    'Top of the morning — let’s triage reality before it triages us.',
  ],
  afternoon: [
    'Halfway through the gauntlet — steady as she goes.',
    'The afternoon slump called; we’re screening its calls.',
    'Midday intermission. What still deserves your energy?',
    'Momentum looks good on you. Here’s what’s left on the docket.',
    'Post-lunch clarity check: separate the urgent from the merely loud.',
    'Still standing, still on schedule — mostly.',
    'Back from the trenches? Let’s plot the second half cleanly.',
    'Afternoon pulse check — calm head, clear timeline.',
  ],
  evening: [
    'Daylight has clocked out. Care for a calm look ahead?',
    'Winding down, or sneaking in one last plot twist?',
    'You survived the day’s calendar gymnastics. Bravo.',
    'Evening debrief — no slide decks, no buzzwords, just facts.',
    'Curtain call for today. Anything stubborn can meet tomorrow’s sharper mind.',
    'The quiet shift starts now. Tie up loose ends and breathe.',
    'Twilight check-in: what’s done, what’s lingering, what’s next.',
    'Officially past peak chaos — enjoy the exhale.',
  ],
  night: [
    'Burning the midnight oil? Tomorrow-you might file a grievance.',
    'Bold strategy auditing your calendar at this hour.',
    'Quiet hours are sacred. Capture the thought, then call it a night.',
    'Still awake? At least let Amta carry the remembering.',
    'Late-night strategist mode. Jot it down before it evaporates.',
  ],
};

const EN_SITUATIONAL = {
  clearDay: [
    'Suspiciously clear schedule. Enjoy the rare plot hole.',
    'Not a single meeting in sight. Proceed with cautious delight.',
    'Wide-open horizon — guard this whitespace fiercely.',
  ],
  weekend: [
    'Off the clock — unless someone talked you into otherwise.',
    'Weekend mode. Let’s keep the itinerary light and unbothered.',
    'Technically a day off. Just checking in, no pressure.',
  ],
  overdueHeavy: [
    'A few ghosts from yesterday are rattling the shutters.',
    'Plot twist: a couple of promises followed you from earlier.',
    'Nothing drastic — just a few overdue loose ends waving politely.',
  ],
};

const AR_GREETINGS: Record<DayPeriod, string[]> = {
  morning: [
    'صباح الخير — يوم جديد وصفحة مرتّبة بانتظارك.',
    'قهوة طازجة وجدول واضح. خلّينا نضبط إيقاع اليوم.',
    'قبل ما تزاحمك الرسائل، هذي خريطة يومك بهدوء.',
    'البداية الهادئة تصنع يوماً ذكياً.',
    'كل موعد في مكانه، وكل وعد في الحسبان.',
  ],
  afternoon: [
    'منتصف الطريق — ماشي بخطى ثابتة.',
    'لحظة ترتيب سريعة للنصف الثاني من اليوم.',
    'خلّينا نفرز المهم فعلاً عن اللي بس مستعجل.',
    'لسّه الأمور تحت السيطرة — شوف شن بقي لك اليوم.',
    'استراحة تركيز: وين وصلت وشن الخطوة الجاية؟',
  ],
  evening: [
    'انتهى صخب النهار — نظرة هادئة على ما تبقّى.',
    'الموعد الأخير قريب، واليوم يستاهل ختام مرتّب.',
    'الوقت صار أهدأ الآن. رتّب بكرة وريّح بالك.',
    'ملخص المساء: بلا ضجيج، بس الأهم والأوضح.',
    'خلصت جولة اليوم — أي شي باقي ينتظر صباحاً أروق.',
  ],
  night: [
    'لسّه سهران؟ خلّي أمتى يتذكر عنك وارتاح.',
    'ساعات الهدوء مقدّسة — سجّل الفكرة وكمّلها بكرة.',
    'تخطيط آخر الليل له طعم مختلف، بس ما تنساش تنام.',
  ],
};

const AR_SITUATIONAL = {
  clearDay: [
    'جدول فاضي بشكل لطيف — استثمر المساحة بذكاء.',
    'ما فيش ولا اجتماع في الأفق. فرصة ذهبية للتركيز.',
  ],
  weekend: [
    'عطلة نهاية الأسبوع — خلّي جدولك خفيف وبلا استعجال.',
    'اليوم للراحة… إلا لو في وعد مهم.',
  ],
  overdueHeavy: [
    'في شوية التزامات من قبل قاعدة تنتظر لفتة سريعة.',
    'بضع مهام متأخرة — نخلصها بهدوء ونقفل ملفها.',
  ],
};

export function getDayPeriod(minutesOfDay: number): DayPeriod {
  const hour = Math.floor(((minutesOfDay % 1440) + 1440) % 1440 / 60);
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

export function getGreetingPhrase(ctx: GreetingContext): string {
  const seed = Math.abs(Math.floor(ctx.seed ?? 0));
  const period = getDayPeriod(ctx.minutesOfDay);

  if (ctx.lang === 'ar') {
    const pool = [...AR_GREETINGS[period]];
    if (ctx.isToday && ctx.isWeekend && ctx.scheduledCount <= 2) {
      pool.push(...AR_SITUATIONAL.weekend);
    }
    if (ctx.isToday && ctx.scheduledCount === 0 && ctx.overdueCount === 0) {
      pool.push(...AR_SITUATIONAL.clearDay);
    }
    if (ctx.isToday && ctx.overdueCount >= 3) {
      pool.push(...AR_SITUATIONAL.overdueHeavy);
    }
    return pool[seed % pool.length];
  }

  const pool = [...EN_GREETINGS[period]];
  if (ctx.isToday && ctx.isWeekend && ctx.scheduledCount <= 2) {
    pool.push(...EN_SITUATIONAL.weekend);
  }
  if (ctx.isToday && ctx.scheduledCount === 0 && ctx.overdueCount === 0) {
    pool.push(...EN_SITUATIONAL.clearDay);
  }
  if (ctx.isToday && ctx.overdueCount >= 3) {
    pool.push(...EN_SITUATIONAL.overdueHeavy);
  }
  return pool[seed % pool.length];
}

export function getGreetingPoolSize(ctx: GreetingContext): number {
  const period = getDayPeriod(ctx.minutesOfDay);
  const base = ctx.lang === 'ar' ? AR_GREETINGS[period].length : EN_GREETINGS[period].length;
  const sit = ctx.lang === 'ar' ? AR_SITUATIONAL : EN_SITUATIONAL;
  let extra = 0;
  if (ctx.isToday && ctx.isWeekend && ctx.scheduledCount <= 2) extra += sit.weekend.length;
  if (ctx.isToday && ctx.scheduledCount === 0 && ctx.overdueCount === 0) extra += sit.clearDay.length;
  if (ctx.isToday && ctx.overdueCount >= 3) extra += sit.overdueHeavy.length;
  return base + extra;
}
