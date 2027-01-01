import type { AppView, Language } from '../types';

export interface HelpSection {
  heading: string;
  /** Wrap text in backticks to render it as a key or command. */
  body?: string;
  bullets?: string[];
}

export interface HelpArticle {
  title: string;
  summary: string;
  sections: HelpSection[];
}

export type HelpTopicId =
  | 'start'
  | 'quick-add'
  | 'calendar'
  | 'tasks'
  | 'assistant'
  | 'notifications'
  | 'offline'
  | 'backup'
  | 'shortcuts';

export type HelpTopic = {
  id: HelpTopicId;
  /** Page the "open" button leads to. */
  relatedView?: AppView;
} & Record<Language, HelpArticle>;

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'start',
    relatedView: 'today',
    en: {
      title: 'Getting started',
      summary: 'What each page is for, and how to set Amta up in a minute.',
      sections: [
        {
          heading: 'The pages',
          bullets: [
            'Today: your day as an arc, a live countdown to what comes next, your timeline, open slots, overdue items, and a look at tomorrow.',
            'Calendar: day, week, month, and agenda views.',
            'Tasks: everything still open, with filters.',
            'Assistant: ask about your schedule or add items by chat.',
          ],
        },
        {
          heading: 'First setup',
          bullets: [
            'Open Settings and check the time zone, working days, and working hours. Free slots are calculated from them.',
            'Turn on notifications if you want reminders when the app is closed.',
            'Press Quick Add and type your first appointment.',
          ],
        },
        {
          heading: 'The sidebar',
          body: 'Types, Categories, Priorities, and People each open a list page. To shrink it to icons or open it again, press `Ctrl+B`, click or drag its edge, or double-click an empty spot in it. Scroll the mouse wheel over it to move between pages. On a phone, open it from the menu button in the top bar, or swipe the page sideways to move between the tabs at the bottom. Amta remembers your choice on each device.',
        },
      ],
    },
    ar: {
      title: 'البداية',
      summary: 'وظيفة كل صفحة، وكيف تجهّز أمتى في دقيقة.',
      sections: [
        {
          heading: 'الصفحات',
          bullets: [
            'اليوم: يومك على شكل قوس وعدّ تنازلي للموعد القادم والجدول الزمني والأوقات المتاحة والمتأخرات ونظرة على الغد.',
            'التقويم: عرض باليوم أو الأسبوع أو الشهر أو الأجندة.',
            'المهام: كل ما لم يكتمل بعد، مع التصفية.',
            'المساعد: اسأل عن جدولك أو أضف عناصر بالمحادثة.',
          ],
        },
        {
          heading: 'الإعداد الأول',
          bullets: [
            'افتح الإعدادات وتأكد من المنطقة الزمنية وأيام وساعات العمل، فالأوقات المتاحة تُحسب منها.',
            'فعّل الإشعارات إذا أردت تذكيرات والتطبيق مغلق.',
            'اضغط إضافة سريعة واكتب أول موعد.',
          ],
        },
        {
          heading: 'القائمة الجانبية',
          body: 'النوع والتصنيف والأولوية والأشخاص يفتح كل منها صفحة قائمة. لتصغيرها إلى أيقونات أو فتحها اضغط `Ctrl+B` أو انقر على حافتها أو اسحبها، أو انقر مرتين على مكان فارغ فيها. حرّك عجلة الفأرة فوقها للتنقل بين الصفحات. على الهاتف افتحها من زر القائمة في الشريط العلوي، أو اسحب الصفحة جانبياً للتنقل بين التبويبات في الأسفل. يتذكر أمتى اختيارك على كل جهاز.',
        },
      ],
    },
  },
  {
    id: 'quick-add',
    en: {
      title: 'Adding items',
      summary: 'Write it the way you would say it, in English or Arabic.',
      sections: [
        {
          heading: 'Write a sentence',
          body: 'Open Quick Add with the button or the `Q` key, then type something like `Meeting with Ahmed tomorrow at 12 PM`. Amta fills in the title, date, time, person, and type. Check the fields before saving.',
        },
        {
          heading: 'Fields worth knowing',
          bullets: [
            'Unscheduled: for a task with no date yet.',
            'More details: person, place, notes, reminders, and repeat.',
            'Overlap warning: appears when the time clashes with another item.',
          ],
        },
        {
          heading: 'Smart parse',
          body: 'This button uses Gemini for harder sentences. It appears only when you are online and a Gemini key is set on the server.',
        },
      ],
    },
    ar: {
      title: 'إضافة العناصر',
      summary: 'اكتبها كما تقولها، بالعربية أو الإنجليزية.',
      sections: [
        {
          heading: 'اكتب جملة',
          body: 'افتح الإضافة السريعة بالزر أو بمفتاح `Q`، ثم اكتب مثلاً `اجتماع مع أحمد غداً الساعة 12`. يملأ أمتى العنوان والتاريخ والوقت والشخص والنوع. راجع الحقول قبل الحفظ.',
        },
        {
          heading: 'حقول مفيدة',
          bullets: [
            'بدون تاريخ: لمهمة لم تحدد موعدها بعد.',
            'تفاصيل إضافية: الشخص والمكان والملاحظات والتذكيرات والتكرار.',
            'تنبيه التعارض: يظهر عندما يتداخل الوقت مع عنصر آخر.',
          ],
        },
        {
          heading: 'التحليل الذكي',
          body: 'يستخدم هذا الزر Gemini للجمل الأصعب. يظهر فقط عند الاتصال بالإنترنت ووجود مفتاح Gemini على الخادم.',
        },
      ],
    },
  },
  {
    id: 'calendar',
    relatedView: 'calendar',
    en: {
      title: 'Calendar',
      summary: 'See your time and move things around.',
      sections: [
        {
          heading: 'Move and add',
          bullets: [
            'Drag an event to another time or day to reschedule it. On a phone, hold it for a moment first. You can undo right after.',
            'With a mouse, drag the bottom edge of an event to change how long it lasts.',
            'Press an empty slot to add something there.',
            'On a phone, swipe the calendar sideways to change the day or month. Swiping the area above it changes the page.',
            'Repeated copies of an event cannot be dragged. Open the event and change its date instead.',
          ],
        },
        {
          heading: 'Free time',
          body: 'Open slots only count time inside your working hours. Change those hours in Settings.',
        },
      ],
    },
    ar: {
      title: 'التقويم',
      summary: 'شاهد وقتك وانقل مواعيدك.',
      sections: [
        {
          heading: 'النقل والإضافة',
          bullets: [
            'اسحب الموعد إلى وقت أو يوم آخر لإعادة جدولته. على الهاتف اضغط عليه مطولاً أولاً. يمكنك التراجع مباشرة.',
            'بالفأرة، اسحب الحافة السفلية للموعد لتغيير مدته.',
            'اضغط على وقت فارغ للإضافة فيه.',
            'على الهاتف اسحب التقويم جانبياً لتغيير اليوم أو الشهر. السحب في المنطقة التي فوقه يغيّر الصفحة.',
            'لا يمكن سحب النسخ المتكررة من موعد. افتح الموعد وغيّر تاريخه.',
          ],
        },
        {
          heading: 'الوقت المتاح',
          body: 'تُحسب الأوقات المتاحة داخل ساعات عملك فقط. يمكنك تغييرها من الإعدادات.',
        },
      ],
    },
  },
  {
    id: 'tasks',
    relatedView: 'tasks',
    en: {
      title: 'Tasks and lists',
      summary: 'Find items by type, category, priority, or person.',
      sections: [
        {
          heading: 'List pages',
          bullets: [
            'Open Types, Categories, Priorities, or People from the sidebar to see every value with its open, overdue, and total counts.',
            'Click a row to see its items. Click a column title to sort.',
          ],
        },
        {
          heading: 'Your own values',
          bullets: [
            'Press Add on a list page to create a value.',
            'Renaming one updates every item that uses it.',
            'You can delete a value once no item uses it. Built-in values cannot be changed.',
            'People are added by typing a name on an item.',
          ],
        },
        {
          heading: 'Filters on the Tasks page',
          body: 'Use the dropdowns above the list. You can combine type, category, and priority.',
        },
        {
          heading: 'Several items at once',
          body: 'Press Select, tick the items, then mark them done or delete them together. Deleting a repeating item removes all its repeats.',
        },
        {
          heading: 'Trash',
          body: 'Amta asks before it deletes an item, then keeps it in the Trash for 3 days. Open Trash from the sidebar to restore an item or delete it for good.',
        },
        {
          heading: 'Finishing something',
          body: 'When you mark an item done, a small window lets you write how it went and add follow-up tasks. You can skip it or undo.',
        },
      ],
    },
    ar: {
      title: 'المهام والقوائم',
      summary: 'اعثر على العناصر حسب النوع أو التصنيف أو الأولوية أو الشخص.',
      sections: [
        {
          heading: 'صفحات القوائم',
          bullets: [
            'افتح النوع أو التصنيف أو الأولوية أو الأشخاص من القائمة الجانبية لرؤية كل قيمة مع عدد المفتوحة والمتأخرة والإجمالي.',
            'اضغط على صف لعرض عناصره، وعلى عنوان العمود للترتيب.',
          ],
        },
        {
          heading: 'قيمك الخاصة',
          bullets: [
            'اضغط إضافة في صفحة القائمة لإنشاء قيمة.',
            'إعادة التسمية تحدّث كل العناصر التي تستخدم القيمة.',
            'يمكنك حذف القيمة عندما لا يستخدمها أي عنصر. القيم الأساسية لا تتغير.',
            'يُضاف الأشخاص بكتابة الاسم في أحد العناصر.',
          ],
        },
        {
          heading: 'التصفية في صفحة المهام',
          body: 'استخدم القوائم المنسدلة فوق القائمة. يمكنك الجمع بين النوع والتصنيف والأولوية.',
        },
        {
          heading: 'عدة عناصر معاً',
          body: 'اضغط «تحديد» واختر العناصر، ثم علّمها كمنجزة أو احذفها معاً. حذف عنصر متكرر يحذف كل تكراراته.',
        },
        {
          heading: 'سلة المهملات',
          body: 'يسألك أمتى قبل حذف أي عنصر، ثم يحتفظ به في سلة المهملات 3 أيام. افتحها من القائمة الجانبية لاستعادة عنصر أو حذفه نهائياً.',
        },
        {
          heading: 'عند الإنجاز',
          body: 'عند إكمال عنصر تظهر نافذة صغيرة لكتابة ملاحظة وإضافة مهام متابعة. يمكنك التخطي أو التراجع.',
        },
      ],
    },
  },
  {
    id: 'assistant',
    relatedView: 'assistant',
    en: {
      title: 'Assistant and commands',
      summary: 'Commands work instantly. Open questions need Gemini.',
      sections: [
        {
          heading: 'Commands',
          body: 'Press a shortcut above the message box, or type `/` at the start of a message to see the full list.',
          bullets: [
            '`/today`, `/tomorrow`, `/week`: your schedule.',
            '`/free`: your next open hour and the gaps left today.',
            '`/overdue`: items you missed.',
            '`/people`: open items grouped by person.',
            '`/add Call Sara tomorrow at 4pm`: prepares an item for you to confirm.',
            '`/clear`: starts a new chat.',
          ],
        },
        {
          heading: 'Mentions',
          body: 'Type `@` to point to a person, a category, or an item.',
        },
        {
          heading: 'What needs Gemini',
          body: 'Commands read your schedule directly, so they work offline and without a key. Free-form questions need an internet connection and `GEMINI_API_KEY` set on the server.',
        },
      ],
    },
    ar: {
      title: 'المساعد والأوامر',
      summary: 'الأوامر تعمل فوراً. الأسئلة المفتوحة تحتاج Gemini.',
      sections: [
        {
          heading: 'الأوامر',
          body: 'اضغط أحد الاختصارات فوق مربع الكتابة، أو اكتب `/` في بداية الرسالة لعرض القائمة كاملة.',
          bullets: [
            '`/today` و `/tomorrow` و `/week`: جدولك.',
            '`/free`: أقرب ساعة متاحة والفراغات المتبقية اليوم.',
            '`/overdue`: العناصر المتأخرة.',
            '`/people`: العناصر المفتوحة حسب الشخص.',
            '`/add اتصال مع سارة غداً الساعة 4`: يجهّز عنصراً لتأكيده.',
            '`/clear`: يبدأ محادثة جديدة.',
          ],
        },
        {
          heading: 'الإشارة',
          body: 'اكتب `@` للإشارة إلى شخص أو تصنيف أو عنصر.',
        },
        {
          heading: 'ما الذي يحتاج Gemini',
          body: 'الأوامر تقرأ جدولك مباشرة، فتعمل بدون إنترنت وبدون مفتاح. الأسئلة الحرة تحتاج اتصالاً بالإنترنت وضبط `GEMINI_API_KEY` على الخادم.',
        },
      ],
    },
  },
  {
    id: 'notifications',
    relatedView: 'settings',
    en: {
      title: 'Reminders',
      summary: 'Get reminded even when Amta is closed.',
      sections: [
        {
          heading: 'Turn them on',
          bullets: [
            'Enable notifications in Settings on every device you use, and allow them when the browser asks.',
            'On iPhone and iPad, add Amta to the Home Screen first and open it from there.',
            'Use Send test to check that they arrive.',
          ],
        },
        {
          heading: 'Quiet hours',
          body: 'Reminders that fall inside quiet hours are skipped, not sent later. If you need an early reminder, shorten your quiet hours.',
        },
        {
          heading: 'Privacy',
          body: 'Hide details on lock screen replaces titles and places with a general reminder.',
        },
      ],
    },
    ar: {
      title: 'التذكيرات',
      summary: 'تصلك التذكيرات حتى وأمتى مغلق.',
      sections: [
        {
          heading: 'التفعيل',
          bullets: [
            'فعّل الإشعارات من الإعدادات على كل جهاز تستخدمه، واسمح بها عندما يطلب المتصفح.',
            'على iPhone و iPad أضف أمتى إلى الشاشة الرئيسية أولاً وافتحه منها.',
            'استخدم إرسال تجربة للتأكد من وصولها.',
          ],
        },
        {
          heading: 'ساعات الهدوء',
          body: 'التذكيرات التي تقع داخل ساعات الهدوء يتم تخطيها ولا تُرسل لاحقاً. إذا احتجت تذكيراً مبكراً فقلّص ساعات الهدوء.',
        },
        {
          heading: 'الخصوصية',
          body: 'خيار إخفاء التفاصيل على شاشة القفل يستبدل العناوين والأماكن بتذكير عام.',
        },
      ],
    },
  },
  {
    id: 'offline',
    relatedView: 'settings',
    en: {
      title: 'Install and offline',
      summary: 'Keep working without a connection.',
      sections: [
        {
          heading: 'Install',
          body: 'Press Install app in the sidebar when it appears. On iPhone and iPad, use Share, then Add to Home Screen.',
        },
        {
          heading: 'Updates',
          body: 'Amta updates itself. If you are typing or have a window open, it waits until you finish.',
        },
        {
          heading: 'Without internet',
          bullets: [
            'You can view, add, edit, and complete items.',
            'Changes wait on the device and sync when you reconnect.',
            'Settings shows how many changes are waiting, and has a Sync now button.',
          ],
        },
      ],
    },
    ar: {
      title: 'التثبيت والعمل بدون إنترنت',
      summary: 'واصل العمل بدون اتصال.',
      sections: [
        {
          heading: 'التثبيت',
          body: 'اضغط تثبيت التطبيق في القائمة الجانبية عند ظهوره. على iPhone و iPad استخدم مشاركة ثم إضافة إلى الشاشة الرئيسية.',
        },
        {
          heading: 'بدون إنترنت',
          bullets: [
            'يمكنك عرض العناصر وإضافتها وتعديلها وإكمالها.',
            'تبقى التعديلات على الجهاز وتتم مزامنتها عند عودة الاتصال.',
            'تعرض الإعدادات عدد التعديلات المنتظرة وفيها زر المزامنة الآن.',
          ],
        },
      ],
    },
  },
  {
    id: 'backup',
    relatedView: 'settings',
    en: {
      title: 'Backup and account',
      summary: 'Keep a copy, and keep others out.',
      sections: [
        {
          heading: 'Backup',
          bullets: [
            'Export JSON saves a full copy you can restore later.',
            'Export .ics creates a file other calendar apps can open.',
            'Import backup replaces your current schedule. Export a copy first.',
          ],
        },
        {
          heading: 'Account',
          body: 'Online, you log in with your email. Your photo, name, phone and password are in Profile, at the bottom of the sidebar. Changing the password logs out your other devices. To log out, press the door icon at the top of the sidebar.',
        },
        {
          heading: 'Passcode',
          body: 'This is for running Amta yourself without accounts. If Amta runs on a public server, set a passcode of at least 6 characters in Settings. Without one, anyone with the address can open your schedule.',
        },
      ],
    },
    ar: {
      title: 'النسخ الاحتياطي والحساب',
      summary: 'احتفظ بنسخة، واحمِ جدولك.',
      sections: [
        {
          heading: 'النسخ الاحتياطي',
          bullets: [
            'تصدير JSON يحفظ نسخة كاملة يمكن استعادتها.',
            'تصدير ‎.ics ينشئ ملفاً تفتحه تطبيقات التقويم الأخرى.',
            'استعادة نسخة تستبدل جدولك الحالي. صدّر نسخة منه أولاً.',
          ],
        },
        {
          heading: 'الحساب',
          body: 'في النسخة المنشورة على الإنترنت تدخل ببريدك الإلكتروني. تجد صورتك واسمك وهاتفك وكلمة المرور في الملف الشخصي أسفل القائمة الجانبية. تغيير كلمة المرور يُسجّل خروج أجهزتك الأخرى. لتسجيل الخروج اضغط أيقونة الباب أعلى القائمة الجانبية.',
        },
        {
          heading: 'رمز المرور',
          body: 'هذا لتشغيل أمتى بنفسك دون حسابات. إذا كان أمتى على خادم عام فاضبط رمز مرور من 6 أحرف على الأقل في الإعدادات. بدونه يستطيع أي شخص لديه الرابط فتح جدولك.',
        },
      ],
    },
  },
  {
    id: 'shortcuts',
    en: {
      title: 'Keyboard shortcuts',
      summary: 'On a Mac, use Cmd in place of Ctrl.',
      sections: [
        {
          heading: 'Anywhere',
          bullets: [
            '`Q`: Quick Add (when you are not typing in a field).',
            '`Ctrl+K`: search.',
            '`Ctrl+B`: shrink or open the sidebar.',
            '`Esc`: close the open window.',
          ],
        },
        {
          heading: 'In the assistant',
          bullets: [
            '`Enter`: send.',
            '`Shift+Enter`: new line.',
            '`Tab`: accept the highlighted suggestion.',
          ],
        },
      ],
    },
    ar: {
      title: 'اختصارات لوحة المفاتيح',
      summary: 'على أجهزة Mac استخدم Cmd بدلاً من Ctrl.',
      sections: [
        {
          heading: 'في أي مكان',
          bullets: [
            '`Q`: إضافة سريعة (عندما لا تكتب في حقل).',
            '`Ctrl+K`: بحث.',
            '`Ctrl+B`: تصغير القائمة الجانبية أو فتحها.',
            '`Esc`: إغلاق النافذة المفتوحة.',
          ],
        },
        {
          heading: 'في المساعد',
          bullets: [
            '`Enter`: إرسال.',
            '`Shift+Enter`: سطر جديد.',
            '`Tab`: قبول الاقتراح المحدد.',
          ],
        },
      ],
    },
  },
];
