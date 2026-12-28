import { createDemo } from './seed';
import { fillPatientExamples, fillPlans, fillVisits } from './sample-visits';
import { fillInvoices, fillLedger } from './sample-finance';
import { shiftDay } from './date';
import { PlanStatus, type ClinicData } from './models';
import { labStages, type LabStatus, type LabWorkType } from './laboratory';
import { ticketName } from './sample-files';

type Case = [
  planId: string,
  work: LabWorkType,
  tooth: number | null,
  material: string,
  state: LabStatus,
  due: number,
  cost: number,
];
const cases: Case[] = [
  ['PL-0105', 'Dental crown', 25, 'Zirconia', 'Ready for delivery', 1, 75],
  ['PL-0106', 'Orthodontic appliance', null, 'Acrylic', 'Revision required', -2, 42],
  ['PL-0107', 'Implant crown', 24, 'Zirconia', 'Delivered to clinic', -1, 95],
  ['PL-0109', 'Veneer', 12, 'Ceramic', 'Fitted / completed', -3, 54],
  ['PL-0110', 'Dental bridge', 34, 'Zirconia', 'Accepted', 3, 180],
  ['PL-0111', 'Denture', null, 'Acrylic', 'Draft', 6, 0],
  ['PL-0112', 'Surgical guide', null, 'Resin', 'Sent to laboratory', 5, 60],
  ['PL-0113', 'Dental crown', 15, 'Ceramic', 'Cancelled', -1, 0],
];
function fillLab(s: ClinicData, today: string) {
  const day = (offset: number) => shiftDay(today, offset);
  s.laboratories[0].notes = 'تنسيق الاستلام مع المختبر قبل الظهر.';
  s.laboratories[1].notes = 'يستقبل الطلبات الرقمية ومرفقات المسح.';
  s.labOrders[0].instructions = 'يرجى مطابقة اللون المسجل في الطلب.';
  for (const [index, [planId, workType, tooth, material, status, due, price]] of cases.entries()) {
    const id = 'LO-0' + (101 + index);
    const lab = s.laboratories.find((l) => l.services.includes(workType))!;
    let plan = s.plans.find((p) => p.id === planId);
    if (!plan) {
      const cancelled = status === 'Cancelled';
      plan = {
        id: planId,
        title: workType,
        patientId: s.patients[5 + index].id,
        dentistId: s.staff[1 + ((5 + index) % 3)].id,
        status: cancelled ? PlanStatus.Cancelled : PlanStatus.InProgress,
        date: day(-14),
        sessions: [],
        procedures: [
          {
            label: workType,
            tooth,
            expectedSessions: 2,
            fee: (price + 95) * 1000,
            status: cancelled ? 'Cancelled' : 'Planned',
          },
        ],
      };
      s.plans.push(plan);
    }
    const author = s.staff.find((d) => d.id === plan.dentistId)!.name;
    const cost = price * 1000;
    const path: LabStatus[] =
      status === 'Revision required'
        ? [...labStages.slice(0, 5), status]
        : status === 'Cancelled'
          ? ['Draft', 'Sent to laboratory', 'Cancelled']
          : labStages.slice(0, labStages.indexOf(status) + 1);
    const createdDate = day(-10);
    const deliveredDate = path.includes('Delivered to clinic') ? day(-5) : '';
    const history = path.map((action, j) => ({
      id: id + '-event-' + j,
      action,
      author,
      at: new Date(day(-10 + j) + 'T11:00:00').toISOString(),
      note:
        action === 'Revision required'
          ? 'تعديل المقاس قبل إعادة التسليم.'
          : action === 'Cancelled'
            ? 'تغيير الخطة قبل بدء التصنيع.'
            : '',
      ...(j === 0 && cost ? { costChange: cost } : {}),
      ...(action === 'Delivered to clinic' ? { deliveryDate: deliveredDate } : {}),
    }));
    const fitted = status === 'Fitted / completed';
    if (fitted) {
      const event = history[history.length - 1];
      plan.sessions.push({
        id: event.id,
        at: event.at,
        author,
        labOrderId: id,
        note: 'تأكيد التركيب مع المختبر.',
      });
    }
    s.labOrders.push({
      id,
      patientId: plan.patientId,
      laboratoryId: lab.id,
      planId,
      status,
      history,
      createdDate,
      dueDate: day(due),
      deliveredDate,
      cost,
      workType,
      material,
      shade: tooth ? (index % 2 ? 'A1' : 'A2') : 'Clear',
      quantity: 1,
      implant: workType === 'Implant crown' ? 'Demo fixture 4.1 mm' : '',
      teeth: workType === 'Dental bridge' ? [34, 35, 36] : tooth ? [tooth] : [],
      instructions:
        status === 'Revision required'
          ? 'إعادة فحص المقاس وإرسال صورة قبل التسليم.'
          : 'تأكيد الموعد مع العيادة وإرفاق بطاقة العمل.',
      payments:
        cost && index < 4
          ? [
              {
                id: 'LP-S' + index,
                amount: fitted ? cost : 20000,
                date: day(-3),
                method: 'Bank transfer',
                author: s.staff[0].name,
              },
            ]
          : [],
      attachments: [],
    });
  }
  for (const order of s.labOrders) {
    const name = ticketName(order.id);
    order.attachments.push({
      id: name,
      name,
      date: order.createdDate,
      category: 'Supporting document',
    });
  }
}

export function createSampleClinic(today: string): ClinicData {
  const s = createDemo(today);
  fillPatientExamples(s, today);
  fillVisits(s, today);
  fillPlans(s, today);
  fillLab(s, today);
  fillInvoices(s, today);
  fillLedger(s, today);
  return s;
}
export const sampleClinic = { key: 'dental-clinic-os.v2.sample', create: createSampleClinic };
