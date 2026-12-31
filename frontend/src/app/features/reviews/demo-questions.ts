import type { ReviewSettings } from './review-models';

// Defaults belong to the demo data source. API clinics receive their own defaults.
const questions = [
  ['How the dentist treated you', 'التعامل مع الطبيب'],
  ['Quality of service and treatment', 'الرضا عن جودة الخدمة والعلاج المقدم'],
  ['How clearly the dentist explained your treatment', 'وضوح شرح الطبيب للعلاج'],
  ['Comfort during treatment', 'الراحة أثناء جلسة العلاج'],
  ['Reception staff', 'تعامل موظفي الاستقبال'],
  ['Waiting time', 'الرضا عن وقت الانتظار'],
  ['Value of the treatment for its cost', 'الرضا عن تكلفة العلاج مقارنة بالخدمة المقدمة'],
];
export function defaultQuestions(): ReviewSettings {
  return {
    comments: true,
    limit: null,
    questions: questions.map(([text, textAr], i) => ({
      text,
      textAr,
      active: true,
      required: i !== 6,
      archived: false,
      used: false,
    })),
  };
}
