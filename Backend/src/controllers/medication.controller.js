import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import { Medication, MedicationLog, Patient } from '../models/index.js';
import { logAudit } from '../middleware/auditLogger.js';
import { MEDICATION_LIMITS } from '../constants/notification.js';
import notificationService from '../services/notification.service.js';
import { bangkokParts, shiftDate, buildDaySchedule, computeAdherence } from '../services/medicationRules.js';

/**
 * medication.controller.js — รายการยา + ยืนยันกินยา + สรุปการกินยา
 * ระบบเป็นเพียงตัวช่วยเตือน/ติดตาม: ไม่ตรวจขนาดยา ไม่เตือนยาตีกัน ไม่ใช่ใบสั่งยา
 * สิทธิ์ตรวจที่ routes (ผู้ป่วยเอง / พยาบาลใน Care Team / ผู้ดูแลที่เชื่อมโยงพร้อมสิทธิ์)
 */

const uniqSorted = (times) => [...new Set(times)].sort();
const audit = (req, patient, action, targetType, targetId) =>
  logAudit({
    userId: req.user.userId,
    userName: patient ? `${patient.firstName} ${patient.lastName}` : String(req.user.userId),
    action,
    targetType,
    targetId: String(targetId),
    result: 'Success',
    ipAddress: req.ip,
  });

const notifyIfNurse = (req, medication, action) => {
  if (req.user.role !== 'nurse') return;
  notificationService
    .notifyMedicationChanged({ medication, action, actor: req.user })
    .catch((err) => console.error('notify medication changed failed: - medication.controller.js:31', err.message));
};  

const loadMedication = async (patientId, medicationId) => {
  // ผูกกับ patientId เสมอ — กันแก้/ลบยาของผู้ป่วยคนอื่นด้วยการเดา id
  const med = await Medication.findOne({ _id: medicationId, patientId });
  if (!med) throw new ApiError(404, 'ไม่พบรายการยานี้');
  return med;
};

// GET /api/medications/:patientId?active=true|false
export const listMedications = asyncHandler(async (req, res) => {
  const filter = { patientId: req.params.patientId };
  if (req.query.active === 'true') filter.active = true;
  if (req.query.active === 'false') filter.active = false;
  const meds = await Medication.find(filter).sort({ active: -1, createdAt: -1 });
  res.status(200).json({ success: true, data: meds });
});

// POST /api/medications/:patientId
export const createMedication = asyncHandler(async (req, res) => {
  const { patientId } = req.params;
  const count = await Medication.countDocuments({ patientId, active: true });
  if (count >= MEDICATION_LIMITS.maxPerPatient) throw new ApiError(400, `เพิ่มยาที่ใช้อยู่ได้สูงสุด ${MEDICATION_LIMITS.maxPerPatient} รายการ`);

  const { name, dosage, instructions, times, startDate, endDate } = req.body;
  if (startDate && endDate && new Date(endDate) < new Date(startDate)) throw new ApiError(400, 'วันสิ้นสุดต้องไม่ก่อนวันเริ่ม');

  const med = await Medication.create({
    patientId, name, dosage: dosage || '', instructions: instructions || '', times: uniqSorted(times),
    startDate: startDate || null, endDate: endDate || null,
    createdByRole: req.user.role, createdByUserId: req.user.userId,
  });
  const patient = await Patient.findById(patientId).select('firstName lastName');
  await audit(req, patient, `Added medication for Patient ${patientId}`, 'medication', med._id);
  notifyIfNurse(req, med, 'added');
  res.status(201).json({ success: true, message: 'เพิ่มรายการยาสำเร็จ', data: med });
});

// PATCH /api/medications/:patientId/:medicationId
export const updateMedication = asyncHandler(async (req, res) => {
  const { patientId, medicationId } = req.params;
  const med = await loadMedication(patientId, medicationId);
  const wasActive = med.active;
  for (const f of ['name', 'dosage', 'instructions', 'active', 'startDate', 'endDate']) {
    if (req.body[f] !== undefined) med[f] = req.body[f];
  }
  if (req.body.times) med.times = uniqSorted(req.body.times);
  if (med.startDate && med.endDate && med.endDate < med.startDate) throw new ApiError(400, 'วันสิ้นสุดต้องไม่ก่อนวันเริ่ม');
  if (req.body.active === true) {
    const others = await Medication.countDocuments({ patientId, active: true, _id: { $ne: med._id } });
    if (others >= MEDICATION_LIMITS.maxPerPatient) throw new ApiError(400, `ยาที่ใช้อยู่ได้สูงสุด ${MEDICATION_LIMITS.maxPerPatient} รายการ`);
  }
  await med.save();
  await audit(req, null, `Updated medication ${medicationId} of Patient ${patientId}`, 'medication', med._id);
  if (wasActive && !med.active) notifyIfNurse(req, med, 'stopped');
  else if (!wasActive && med.active) notifyIfNurse(req, med, 'resumed');
  else notifyIfNurse(req, med, 'updated');
  res.status(200).json({ success: true, message: 'บันทึกรายการยาสำเร็จ', data: med });
});

// DELETE /api/medications/:patientId/:medicationId — ลบยาและประวัติการกินยาของยานั้น (ข้อมูลที่ผู้ใช้กรอกเอง)
export const deleteMedication = asyncHandler(async (req, res) => {
  const { patientId, medicationId } = req.params;
  // การลบจะลบประวัติการกินยาของผู้ป่วยด้วย — พยาบาลหยุดใช้ (active=false) ได้ แต่ลบประวัติไม่ได้
  if (req.user.role === 'nurse') throw new ApiError(403, 'พยาบาลไม่สามารถลบรายการยาได้ หากไม่ใช้แล้วให้เลือก "หยุดใช้"');
  const med = await loadMedication(patientId, medicationId);
  await MedicationLog.deleteMany({ medicationId: med._id });
  await med.deleteOne();
  await audit(req, null, `Deleted medication ${medicationId} of Patient ${patientId}`, 'medication', medicationId);
  res.status(200).json({ success: true, message: 'ลบรายการยาแล้ว' });
});

const MAX_LOOKBACK_DAYS = 31;
const logsSince = (patientId, fromDate) => MedicationLog.find({ patientId, date: { $gte: fromDate } });

// GET /api/medications/:patientId/schedule?date=YYYY-MM-DD  (ค่าเริ่มต้น = วันนี้)
export const getSchedule = asyncHandler(async (req, res) => {
  const { patientId } = req.params;
  const today = bangkokParts().date;
  const date = req.query.date || today;
  if (date > today) throw new ApiError(400, 'ดูตารางยาล่วงหน้าไม่ได้');
  if (date < shiftDate(today, -MAX_LOOKBACK_DAYS)) throw new ApiError(400, `ดูย้อนหลังได้ไม่เกิน ${MAX_LOOKBACK_DAYS} วัน`);
  const [medications, logs] = await Promise.all([Medication.find({ patientId, active: true }), MedicationLog.find({ patientId, date })]);
  res.status(200).json({ success: true, data: { date, doses: buildDaySchedule({ medications, logs, date }) } });
});

// GET /api/medications/:patientId/adherence?days=7
export const getAdherence = asyncHandler(async (req, res) => {
  const { patientId } = req.params;
  const days = Number(req.query.days) || 7;
  const today = bangkokParts().date;
  const [medications, logs] = await Promise.all([Medication.find({ patientId, active: true }), logsSince(patientId, shiftDate(today, -(days - 1)))]);
  res.status(200).json({ success: true, data: computeAdherence({ medications, logs, days }) });
});

// POST /api/medications/:patientId/logs — ยืนยันกินยา/ข้ามยา (เขียนทับได้ถ้ากดผิด)
export const upsertLog = asyncHandler(async (req, res) => {
  const { patientId } = req.params;
  const { medicationId, date, time, status } = req.body;
  const today = bangkokParts().date;
  if (date > today) throw new ApiError(400, 'ยืนยันการกินยาล่วงหน้าไม่ได้');
  if (date < shiftDate(today, -2)) throw new ApiError(400, 'ยืนยันย้อนหลังได้ไม่เกิน 2 วัน');

  const med = await loadMedication(patientId, medicationId);
  if (!med.times.includes(time)) throw new ApiError(400, 'เวลานี้ไม่ตรงกับเวลากินยาที่ตั้งไว้');

  const log = await MedicationLog.findOneAndUpdate(
    { medicationId: med._id, date, time },
    { $set: { patientId, status, loggedAt: new Date(), recordedByRole: req.user.role, recordedByUserId: req.user.userId } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  res.status(200).json({ success: true, message: status === 'taken' ? 'บันทึกว่ากินยาแล้ว' : 'บันทึกว่าข้ามยา', data: log });
});

// DELETE /api/medications/:patientId/logs/:logId — ยกเลิกการยืนยัน (กลับเป็นยังไม่ยืนยัน)
export const deleteLog = asyncHandler(async (req, res) => {
  const { patientId, logId } = req.params;
  const log = await MedicationLog.findOneAndDelete({ _id: logId, patientId });
  if (!log) throw new ApiError(404, 'ไม่พบรายการยืนยัน');
  res.status(200).json({ success: true, message: 'ยกเลิกการยืนยันแล้ว' });
});

export default { listMedications, createMedication, updateMedication, deleteMedication, getSchedule, getAdherence, upsertLog, deleteLog };
