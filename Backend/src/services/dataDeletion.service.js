import { HealthRecord, MealLog, ExerciseLog, Medication, MedicationLog } from '../models/index.js';

/**
 * dataDeletion.service.js — ลบข้อมูลจริงเมื่อ Admin อนุมัติคำขอ DATA_DELETION
 *
 * หมวดที่ลบจริง (ข้อมูลที่ผู้ป่วย/ผู้ดูแลบันทึกเอง ไม่มีผลต่อบัญชีหรือสิทธิ์):
 *   medication      → รายการยา + ประวัติการกินยา
 *   smbg_bp         → บันทึกน้ำตาลในเลือด (SMBG) และความดันโลหิต (รวมรายการที่ถูก soft-delete ไว้)
 *   lab_results     → HbA1c, LDL
 *   meal_exercise   → ประวัติอาหารและออกกำลังกาย
 *   all             → ทุกหมวดด้านบน (ส่วนการปิดบัญชีต้องดำเนินการแยก)
 * หมวดที่ "ยังไม่ลบอัตโนมัติ" (ต้องมีขั้นตอน/นโยบายเฉพาะ จึงคืนรายการให้ Admin ดำเนินการเอง):
 *   personal_info, chat_history, appointment_history, และการปิดบัญชี (all)
 * การลบไม่ย้อนกลับ — เรียกหลัง Admin ยืนยัน (CONFIRMED) เท่านั้น
 */
const EXECUTORS = {
  medication: async (patientId) => {
    const meds = await Medication.find({ patientId }).select('_id');
    const logs = await MedicationLog.deleteMany({ patientId });
    const m = await Medication.deleteMany({ patientId });
    return { medications: m.deletedCount ?? meds.length, medicationLogs: logs.deletedCount };
  },
  smbg_bp: async (patientId) => ({ healthRecords: (await HealthRecord.deleteMany({ patientId, type: { $in: ['SMBG', 'BLOOD_PRESSURE'] } })).deletedCount }),
  lab_results: async (patientId) => ({ labRecords: (await HealthRecord.deleteMany({ patientId, type: { $in: ['HBA1C', 'LDL'] } })).deletedCount }),
  meal_exercise: async (patientId) => ({
    meals: (await MealLog.deleteMany({ patientId })).deletedCount,
    exercises: (await ExerciseLog.deleteMany({ patientId })).deletedCount,
  }),
};

export const AUTO_DELETABLE = Object.keys(EXECUTORS);
export const MANUAL_ONLY = ['personal_info', 'chat_history', 'appointment_history'];

/** คืน { executed: {category: counts}, manual: [categories ที่ต้องดำเนินการเอง] } */
export async function executeDataDeletion(patientId, requestedFields = []) {
  const wantsAll = requestedFields.includes('all');
  const categories = wantsAll ? AUTO_DELETABLE : requestedFields.filter((c) => EXECUTORS[c]);
  const executed = {};
  for (const c of categories) executed[c] = await EXECUTORS[c](patientId);

  const manual = [
    ...requestedFields.filter((c) => !EXECUTORS[c] && c !== 'all'),
    ...(wantsAll ? [...MANUAL_ONLY, 'account_closure'] : []),
  ];
  return { executed, manual: [...new Set(manual)] };
}

export default { executeDataDeletion, AUTO_DELETABLE, MANUAL_ONLY };
