import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import { HealthRecord, Patient } from '../models/index.js';
import healthEvaluationService from '../services/healthEvaluation.service.js';
import { logAudit } from '../middleware/auditLogger.js';
import notificationService from '../services/notification.service.js';
import { env } from '../config/env.js';

/**
 * health.controller.js
 * Map ตรงกับ Frontend: HealthDataInputPage, HealthDataHistoryPage, HealthDataChartPage
 * รองรับ 4 type: SMBG, BLOOD_PRESSURE, HBA1C, LDL (Polymorphic Pattern — Phase 7 HealthRecord Model)
 */

// POST /api/health/:patientId/records
export const createHealthRecord = asyncHandler(async (req, res) => {
  const { patientId } = req.params;
  const { type, date, time, unit, source } = req.body;

  const patient = await Patient.findById(patientId).select('firstName lastName');
  if (!patient) throw new ApiError(404, 'ไม่พบข้อมูลผู้ป่วย');

  // Client ส่งมาเฉพาะ "ช่วงค่า" (rangeKey) — Backend แปลงเป็นค่ากลางช่วงสำหรับพล็อตกราฟ
  // และประเมิน Severity เองทั้งหมด ไม่เชื่อค่าตัวเลข/Severity จาก Client (Phase 4 Security Design)
  const { data: valueData, severity, message } = healthEvaluationService.buildRecordFromRanges(type, req.body);

  const record = await HealthRecord.create({
    patientId,
    type,
    date,
    time,
    unit,
    ...valueData,
    source: source || 'manual',
    recordedBy: req.user.role, // patient | caregiver
    recordedByUserId: req.user.userId,
    evaluatedSeverity: severity,
    evaluatedMessage: message,
  });

  await logAudit({
    userId: req.user.userId,
    userName: `${patient.firstName} ${patient.lastName}`,
    action: `Recorded ${type} for Patient ${patientId}`,
    targetType: 'healthrecord',
    targetId: record._id.toString(),
    result: 'Success',
    ipAddress: req.ip,
  });

  // ค่าผิดปกติ (WARNING/HIGH/CRITICAL) → แจ้งพยาบาลที่ดูแลผู้ป่วย
  if (severity && severity !== 'NORMAL') {
    notificationService
      .notifyAbnormalHealthRecord({ patientId, record })
      .catch((err) => console.error('notify abnormal health failed: - health.controller.js:54', err.message));
  }

  res.status(201).json({ success: true, message: 'บันทึกข้อมูลสุขภาพสำเร็จ', data: record });
});

// GET /api/health/:patientId/records?type=SMBG&startDate=&endDate=&limit=
export const getHealthRecords = asyncHandler(async (req, res) => {
  const { patientId } = req.params;
  const { type, startDate, endDate, limit } = req.query;

  const filter = { patientId };
  if (type) filter.type = type;
  if (startDate || endDate) {
    filter.date = {};
    if (startDate) filter.date.$gte = new Date(startDate);
    if (endDate) filter.date.$lte = new Date(endDate);
  }

  const records = await HealthRecord.find(filter)
    .sort({ date: -1, time: -1, createdAt: -1 })
    .limit(limit ? parseInt(limit, 10) : 100);

  res.status(200).json({ success: true, data: records });
});

// GET /api/health/:patientId/records/chart?type=SMBG&startDate=&endDate=
// สำหรับ HealthDataChartPage — คืนเฉพาะ field ที่ใช้วาดกราฟ (ลด payload)
export const getHealthRecordsForChart = asyncHandler(async (req, res) => {
  const { patientId } = req.params;
  const { type, startDate, endDate } = req.query;

  if (!type) throw new ApiError(400, 'กรุณาระบุ type สำหรับการแสดงกราฟ');

  const filter = { patientId, type };
  if (startDate || endDate) {
    filter.date = {};
    if (startDate) filter.date.$gte = new Date(startDate);
    if (endDate) filter.date.$lte = new Date(endDate);
  }

  const records = await HealthRecord.find(filter)
    .select('type date time smbg bloodPressure hba1c ldl evaluatedSeverity')
    .sort({ date: 1 });

  res.status(200).json({ success: true, data: records });
});

// GET /api/health/:patientId/records/:recordId
export const getHealthRecordById = asyncHandler(async (req, res) => {
  const { patientId, recordId } = req.params;
  // ต้องผูกกับ patientId ใน URL (ที่ผ่านการตรวจสิทธิ์แล้ว) — เดิมค้นด้วย recordId อย่างเดียว ทำให้เปิดอ่านบันทึกของผู้ป่วยคนอื่นได้ถ้ารู้ id
  const record = await HealthRecord.findOne({ _id: recordId, patientId });
  if (!record) throw new ApiError(404, 'ไม่พบข้อมูลรายการนี้');
  res.status(200).json({ success: true, data: record });
});

// ---------- แก้ไข / ลบบันทึกที่กรอกผิด ----------
// เงื่อนไข: เป็นบันทึกที่ผู้ป่วย/ผู้ดูแลกรอกเอง (manual) และอยู่ภายในเวลาที่กำหนด (env.HEALTH_RECORD_EDIT_WINDOW_HOURS)
// เหตุผล: หลังจากนั้นพยาบาลอาจใช้ค่านั้นประกอบการตัดสินใจไปแล้ว — ต้องการแก้ให้แจ้งพยาบาล
async function loadEditableRecord(req) {
  const { patientId, recordId } = req.params;
  const record = await HealthRecord.findOne({ _id: recordId, patientId });
  if (!record) throw new ApiError(404, 'ไม่พบข้อมูลรายการนี้');
  if (record.source !== 'manual' || record.recordedBy === 'nurse') {
    throw new ApiError(403, 'แก้ไขหรือลบได้เฉพาะบันทึกที่ผู้ป่วยหรือผู้ดูแลกรอกเอง');
  }
  const windowMs = env.HEALTH_RECORD_EDIT_WINDOW_HOURS * 60 * 60 * 1000;
  if (Date.now() - new Date(record.createdAt).getTime() > windowMs) {
    throw new ApiError(403, `แก้ไขหรือลบได้ภายใน ${env.HEALTH_RECORD_EDIT_WINDOW_HOURS} ชั่วโมงหลังบันทึก หากต้องการแก้ไขโปรดแจ้งพยาบาล`);
  }
  return record;
}

// PATCH /api/health/:patientId/records/:recordId  (body เหมือนตอนสร้าง; type ต้องตรงกับของเดิม)
export const updateHealthRecord = asyncHandler(async (req, res) => {
  const record = await loadEditableRecord(req);
  if (req.body.type !== record.type) throw new ApiError(400, 'ไม่สามารถเปลี่ยนประเภทของบันทึกได้');

  const previousSeverity = record.evaluatedSeverity;
  const { data: valueData, severity, message } = healthEvaluationService.buildRecordFromRanges(record.type, req.body);

  record.set({
    date: req.body.date,
    time: req.body.time,
    unit: req.body.unit || record.unit,
    ...valueData,
    evaluatedSeverity: severity,
    evaluatedMessage: message,
    editedAt: new Date(),
    editedByUserId: req.user.userId,
  });
  await record.save();

  const patient = await Patient.findById(record.patientId).select('firstName lastName');
  await logAudit({
    userId: req.user.userId,
    userName: patient ? `${patient.firstName} ${patient.lastName}` : String(req.user.userId),
    action: `Edited ${record.type} record ${record._id} (severity ${previousSeverity} -> ${severity})`,
    targetType: 'healthrecord',
    targetId: record._id.toString(),
    result: 'Success',
    ipAddress: req.ip,
  });

  // แก้ให้กลายเป็นค่าผิดปกติ → แจ้งเตือนตามปกติ (dedupeKey เดิมต่อบันทึก ทำให้ไม่แจ้งซ้ำถ้าเคยแจ้งไปแล้ว)
  if (severity && severity !== 'NORMAL') {
    notificationService
      .notifyAbnormalHealthRecord({ patientId: record.patientId, record })
      .catch((err) => console.error('notify abnormal health failed: - health.controller.js', err.message));
  }

  res.status(200).json({ success: true, message: 'แก้ไขบันทึกสำเร็จ', data: record });
});

// DELETE /api/health/:patientId/records/:recordId  (soft delete)
export const deleteHealthRecord = asyncHandler(async (req, res) => {
  const record = await loadEditableRecord(req);
  record.deletedAt = new Date();
  record.deletedByUserId = req.user.userId;
  await record.save();

  const patient = await Patient.findById(record.patientId).select('firstName lastName');
  await logAudit({
    userId: req.user.userId,
    userName: patient ? `${patient.firstName} ${patient.lastName}` : String(req.user.userId),
    action: `Deleted ${record.type} record ${record._id}`,
    targetType: 'healthrecord',
    targetId: record._id.toString(),
    result: 'Success',
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, message: 'ลบบันทึกแล้ว' });
});

export default {
  createHealthRecord,
  getHealthRecords,
  getHealthRecordsForChart,
  getHealthRecordById,
  updateHealthRecord,
  deleteHealthRecord,
};