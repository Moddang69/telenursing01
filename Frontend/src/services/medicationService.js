import apiClient from '../config/apiClient.js';

/** รายการยา + ยืนยันกินยา (Backend: /api/medications) — ทุกฟังก์ชันรับ patientId ของผู้ป่วยที่กำลังดูอยู่ */
export const medicationService = {
  async list(patientId) {
    const res = await apiClient.get(`/medications/${patientId}`);
    return res.data || [];
  },
  async create(patientId, med) {
    const res = await apiClient.post(`/medications/${patientId}`, med);
    return res.data;
  },
  async update(patientId, medicationId, patch) {
    const res = await apiClient.patch(`/medications/${patientId}/${medicationId}`, patch);
    return res.data;
  },
  async remove(patientId, medicationId) {
    await apiClient.delete(`/medications/${patientId}/${medicationId}`);
  },
  // { date, doses: [{ medicationId, name, dosage, instructions, time, status, overdue, logId }] }
  async schedule(patientId, date) {
    const res = await apiClient.get(`/medications/${patientId}/schedule`, { params: date ? { date } : {} });
    return res.data;
  },
  // { days, expected, taken, skipped, missed, percent }
  async adherence(patientId, days = 7) {
    const res = await apiClient.get(`/medications/${patientId}/adherence`, { params: { days } });
    return res.data;
  },
  async log(patientId, { medicationId, date, time, status }) {
    const res = await apiClient.post(`/medications/${patientId}/logs`, { medicationId, date, time, status });
    return res.data;
  },
  async undoLog(patientId, logId) {
    await apiClient.delete(`/medications/${patientId}/logs/${logId}`);
  },
};

export default medicationService;
