import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import mongoose from 'mongoose';
import { User, Patient, Nurse, Caregiver, CaregiverLink, AuditLog, CareTeam, DataRequest, Appointment } from '../models/index.js';
import careTeamService from '../services/careTeam.service.js';
import { purgeUserAccount } from '../services/accountPurge.service.js';
import { notifyNurseApproved } from '../services/accountNotification.service.js';
import { logAudit } from '../middleware/auditLogger.js';

// GET /api/admin/users
export const listUsers = asyncHandler(async (req, res) => {
  const { role, status } = req.query;
  const filter = {};
  if (role) filter.role = role;
  if (status) filter.accountStatus = status;

  const users = await User.find(filter).sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: users });
});

// GET /api/admin/nurses/pending  (รายการพยาบาลที่รออนุมัติ)
export const listPendingNurses = asyncHandler(async (req, res) => {
  const nurses = await Nurse.find({ approvalStatus: 'PENDING_APPROVAL' });
  res.status(200).json({ success: true, data: nurses });
});

// GET /api/admin/nurses  (รายการพยาบาลทั้งหมด — ใช้โดย AdminNurseManagementPage.jsx และ dropdown เลือกพยาบาลใหม่)
// เพิ่มใหม่: เดิม Frontend เรียก endpoint นี้อยู่แล้วแต่ Backend ยังไม่มี route รองรับ
export const listAllNurses = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const filter = {};
  if (status && status !== 'ALL') filter.approvalStatus = status;

  const nurses = await Nurse.find(filter).sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: nurses });
});

// GET /api/admin/dashboard-summary  (สรุปตัวเลขสำหรับ AdminDashboardPage.jsx)
// เพิ่มใหม่: เดิม Frontend เรียก endpoint นี้อยู่แล้วแต่ Backend ยังไม่มี route รองรับ
export const getDashboardSummary = asyncHandler(async (req, res) => {
  const [totalPatients, totalNurses, pendingApproval, activeAssignments, dataDeletionRequests] = await Promise.all([
    Patient.countDocuments(),
    Nurse.countDocuments(),
    Nurse.countDocuments({ approvalStatus: 'PENDING_APPROVAL' }),
    CareTeam.countDocuments({ status: 'ACTIVE' }),
    DataRequest.countDocuments({ type: 'DATA_DELETION', status: { $in: ['REQUESTED', 'UNDER_REVIEW'] } }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      totalPatients,
      totalNurses,
      pendingApproval,
      activeAssignments,
      dataDeletionRequests,
      systemAlerts: 0, // ยังไม่มีระบบ System Alert จริงใน Backend ปัจจุบัน — ใส่ 0 ไว้ก่อนกัน UI พัง
    },
  });
});

// PATCH /api/admin/nurses/:nurseId/approval
export const processNurseApproval = asyncHandler(async (req, res) => {
  const { nurseId } = req.params;
  const { action, reason } = req.body; // action: APPROVED | REJECTED | SUSPENDED | REACTIVATED

  const nurse = await Nurse.findById(nurseId);
  if (!nurse) throw new ApiError(404, 'ไม่พบข้อมูลพยาบาล');

  nurse.approvalStatus = action === 'REACTIVATED' ? 'APPROVED' : action;
  nurse.approvedBy = req.user.userId;
  nurse.approvalHistory.push({ action, reason: reason || null, byAdminId: req.user.userId, at: new Date() });
  await nurse.save();

  // Sync สถานะที่ users ด้วย ถ้า SUSPENDED
  if (action === 'SUSPENDED') {
    await User.findByIdAndUpdate(nurse.userId, { $set: { accountStatus: 'SUSPENDED' } });
  } else if (action === 'REACTIVATED') {
    await User.findByIdAndUpdate(nurse.userId, { $set: { accountStatus: 'ACTIVE' } });
  }

  // แอดมินอนุมัติบัญชีพยาบาล → แจ้งทางอีเมลว่าบัญชีพร้อมใช้งานแล้ว (ส่งแบบไม่รอ ล้มเหลวก็ไม่กระทบการอนุมัติ)
  if (action === 'APPROVED') notifyNurseApproved(nurse);

  await logAudit({
    userId: req.user.userId,
    userName: 'admin',
    action: `${action} Nurse ${nurse.firstName} ${nurse.lastName}${reason ? ` - ${reason}` : ''}`,
    targetType: 'nurse',
    targetId: nurseId,
    result: 'Success',
    ipAddress: req.ip,
  });

  res.status(200).json({ success: true, message: `ดำเนินการ ${action} สำเร็จ`, data: nurse });
});

// GET /api/admin/patients?q=<keyword>  (รายชื่อผู้ป่วยทั้งหมด พร้อมพยาบาลที่ดูแล — รองรับค้นหาด้วยชื่อ/HN)
export const listAllPatients = asyncHandler(async (req, res) => {
  const { q } = req.query;
  const filter = {};
  if (q) {
    const regex = new RegExp(q, 'i');
    filter.$or = [{ firstName: regex }, { lastName: regex }, { hn: regex }];
  }

  const patients = await Patient.find(filter).populate('assignedNurseId', 'firstName lastName').sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: patients });
});

// PATCH /api/admin/patients/:patientId/reassign  (Admin Reassign Nurse)
export const reassignPatientNurse = asyncHandler(async (req, res) => {
  const { patientId } = req.params;
  const { nurseId, reason } = req.body;

  const careTeam = await careTeamService.assignNurse({
    patientId,
    nurseId,
    assignedByUserId: req.user.userId,
    reason: reason || 'Reassigned by admin',
  });

  const nurse = await Nurse.findById(nurseId).select('firstName lastName');

  await logAudit({
    userId: req.user.userId,
    userName: 'admin',
    action: `Changed Patient Assignment for ${patientId} to ${nurse.firstName} ${nurse.lastName}`,
    targetType: 'patient',
    targetId: patientId,
    result: 'Success',
    ipAddress: req.ip,
  });

  res.status(200).json({ success: true, message: 'เปลี่ยนพยาบาลผู้ดูแลสำเร็จ', data: careTeam });
});

// PATCH /api/admin/users/:userId/suspend
export const suspendUser = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const { reason } = req.body;

  const user = await User.findByIdAndUpdate(userId, { $set: { accountStatus: 'SUSPENDED' } }, { new: true });
  if (!user) throw new ApiError(404, 'ไม่พบผู้ใช้งาน');

  await logAudit({
    userId: req.user.userId,
    userName: 'admin',
    action: `Suspended User ${user.email}${reason ? ` - ${reason}` : ''}`,
    targetType: 'user',
    targetId: userId,
    result: 'Success',
    ipAddress: req.ip,
  });

  res.status(200).json({ success: true, message: 'ระงับบัญชีสำเร็จ', data: user });
});

// ---------- จัดการผู้ดูแล (Caregiver) ----------

// GET /api/admin/caregivers?q=<keyword>&status=ACTIVE|SUSPENDED
// รายชื่อผู้ดูแลทั้งหมด + อีเมล/สถานะบัญชี/สถานะยืนยันอีเมล + จำนวนผู้ป่วยที่เชื่อมโยง (ACTIVE) และคำขอที่รออนุมัติ
export const listCaregivers = asyncHandler(async (req, res) => {
  const { q, status } = req.query;

  const filter = {};
  if (q) {
    // escape อักขระพิเศษ regex กันค้นหาด้วยอักขระที่ทำให้ regex พัง/ถูกใช้โจมตี (ReDoS)
    const regex = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const matchedUsers = await User.find({ role: 'caregiver', email: regex }).select('_id').lean();
    filter.$or = [
      { firstName: regex },
      { lastName: regex },
      { phone: regex },
      { userId: { $in: matchedUsers.map((u) => u._id) } },
    ];
  }

  const caregivers = await Caregiver.find(filter).sort({ createdAt: -1 }).lean();
  const users = await User.find({ _id: { $in: caregivers.map((c) => c.userId) } })
    .select('email accountStatus emailVerified lastLoginAt createdAt')
    .lean();
  const userById = new Map(users.map((u) => [String(u._id), u]));

  const linkCounts = await CaregiverLink.aggregate([
    { $match: { caregiverId: { $in: caregivers.map((c) => c._id) }, status: { $in: ['ACTIVE', 'PENDING_VERIFICATION'] } } },
    { $group: { _id: { caregiverId: '$caregiverId', status: '$status' }, count: { $sum: 1 } } },
  ]);
  const countOf = (caregiverId, st) =>
    linkCounts.find((c) => String(c._id.caregiverId) === String(caregiverId) && c._id.status === st)?.count || 0;

  let data = caregivers.map((c) => {
    const u = userById.get(String(c.userId));
    return {
      ...c,
      email: u?.email || null,
      accountStatus: u?.accountStatus || 'ACTIVE',
      emailVerified: !!u?.emailVerified,
      lastLoginAt: u?.lastLoginAt || null,
      activeLinks: countOf(c._id, 'ACTIVE'),
      pendingLinks: countOf(c._id, 'PENDING_VERIFICATION'),
    };
  });
  if (status) data = data.filter((c) => c.accountStatus === status);

  res.status(200).json({ success: true, data });
});

// GET /api/admin/caregivers/:caregiverId/links  (ผู้ป่วยที่ผู้ดูแลคนนี้เชื่อมโยงอยู่ — ใช้แสดงในหน้ายืนยันก่อนลบ)
export const getCaregiverLinksForAdmin = asyncHandler(async (req, res) => {
  const links = await CaregiverLink.find({ caregiverId: req.params.caregiverId })
    .populate('patientId', 'firstName lastName hn')
    .sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: links });
});

// PATCH /api/admin/caregivers/:caregiverId/status   body: { action: 'SUSPEND' | 'REACTIVATE', reason? }
export const setCaregiverStatus = asyncHandler(async (req, res) => {
  const { caregiverId } = req.params;
  const { action, reason } = req.body;

  const caregiver = await Caregiver.findById(caregiverId);
  if (!caregiver) throw new ApiError(404, 'ไม่พบข้อมูลผู้ดูแล');

  const nextStatus = action === 'SUSPEND' ? 'SUSPENDED' : 'ACTIVE';
  const user = await User.findOneAndUpdate(
    { _id: caregiver.userId, role: 'caregiver' },
    { $set: { accountStatus: nextStatus } },
    { new: true }
  );
  if (!user) throw new ApiError(404, 'ไม่พบบัญชีผู้ใช้ของผู้ดูแลรายนี้');

  await logAudit({
    userId: req.user.userId,
    userName: 'admin',
    action: `${action === 'SUSPEND' ? 'Suspended' : 'Reactivated'} Caregiver ${caregiver.firstName} ${caregiver.lastName}${reason ? ` - ${reason}` : ''}`,
    targetType: 'caregiver',
    targetId: caregiverId,
    result: 'Success',
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: action === 'SUSPEND' ? 'ระงับบัญชีผู้ดูแลสำเร็จ' : 'เปิดใช้งานบัญชีผู้ดูแลอีกครั้งสำเร็จ',
    data: { caregiverId, accountStatus: user.accountStatus },
  });
});

// DELETE /api/admin/caregivers/:caregiverId   (ลบบัญชีผู้ดูแลถาวร)
// ลบ User + Caregiver + CaregiverLink ทั้งหมด + Consent/OTP/Notification/Push ของบัญชีนี้ (ดู accountPurge.service.js)
// ไม่ลบ AuditLog และข้อความแชทในห้องของผู้ป่วย — ข้อมูลสุขภาพที่ผู้ป่วยเป็นเจ้าของไม่ถูกแตะต้อง
export const deleteCaregiver = asyncHandler(async (req, res) => {
  const { caregiverId } = req.params;

  const caregiver = await Caregiver.findById(caregiverId);
  if (!caregiver) throw new ApiError(404, 'ไม่พบข้อมูลผู้ดูแล');

  const user = await User.findOne({ _id: caregiver.userId });
  const label = `${caregiver.firstName} ${caregiver.lastName}${user?.email ? ` (${user.email})` : ''}`;

  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    if (user) {
      // กันลบพลาดไปโดนบัญชีที่ไม่ใช่ผู้ดูแล (ข้อมูลไม่สอดคล้องกัน)
      if (user.role !== 'caregiver') throw new ApiError(409, 'บัญชีนี้ไม่ใช่ผู้ดูแล ไม่สามารถลบได้');
      await purgeUserAccount(user, { session });
    } else {
      // กรณีข้อมูลค้าง: มีโปรไฟล์ผู้ดูแลแต่ไม่มี User แล้ว — เก็บกวาดโปรไฟล์ + การเชื่อมโยงที่เหลือ
      await CaregiverLink.deleteMany({ caregiverId: caregiver._id }, { session });
      await Caregiver.deleteOne({ _id: caregiver._id }, { session });
    }
    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }

  await logAudit({
    userId: req.user.userId,
    userName: 'admin',
    action: `Deleted Caregiver ${label}`,
    targetType: 'caregiver',
    targetId: caregiverId,
    result: 'Success',
    ipAddress: req.ip,
  });

  res.status(200).json({ success: true, message: 'ลบผู้ดูแลสำเร็จ' });
});

// GET /api/admin/audit-logs  (Immutable — อ่านอย่างเดียว, filter ตาม query)
export const getAuditLogs = asyncHandler(async (req, res) => {
  const { userId, targetId, result, startDate, endDate, limit } = req.query;

  const filter = {};
  if (userId) filter.userId = userId;
  if (targetId) filter.targetId = targetId;
  if (result) filter.result = result;
  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) filter.createdAt.$gte = new Date(startDate);
    if (endDate) filter.createdAt.$lte = new Date(endDate);
  }

  const logs = await AuditLog.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit ? parseInt(limit, 10) : 200);

  res.status(200).json({ success: true, data: logs });
});

export default {
  listUsers,
  listPendingNurses,
  listAllNurses,
  getDashboardSummary,
  processNurseApproval,
  listAllPatients,
  reassignPatientNurse,
  suspendUser,
  listCaregivers,
  getCaregiverLinksForAdmin,
  setCaregiverStatus,
  deleteCaregiver,
  getAuditLogs,
};

// GET /api/admin/auto-closed-calls — ห้องวิดีโอคอลที่ระบบปิดอัตโนมัติ
export const listAutoClosedCalls = asyncHandler(async (req, res) => {
  const list = await Appointment.find({ 'autoClose.at': { $ne: null } })
    .sort({ 'autoClose.at': -1 })
    .limit(200)
    .select('patientId nurseId dueDateTime status autoClose')
    .populate('patientId', 'firstName lastName hn')
    .populate('nurseId', 'firstName lastName');
  res.status(200).json({ success: true, data: list });
});
