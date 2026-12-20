import mongoose from 'mongoose';
import { DEFAULT_REMINDER_OFFSETS, DEFAULT_RECORD_REMINDER } from '../constants/notification.js';

/**
 * NotificationSetting.js — การตั้งค่าการแจ้งเตือนรายผู้ใช้ (ตั้งในหน้าโปรไฟล์)
 * videoCall.reminders = รายการ "กี่นาทีก่อนวิดีโอคอล" (สูงสุด 3 ค่า, 0 – 40320 นาที)
 * ยังไม่มีเอกสาร = ใช้ค่าต้นแบบ (เปิด, 1 วัน + 1 ชั่วโมง) — เอกสารจะถูกสร้างเมื่อผู้ใช้บันทึกการตั้งค่าครั้งแรกเท่านั้น
 */
const notificationSettingSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    videoCall: {
      enabled: { type: Boolean, default: true },
      reminders: { type: [Number], default: () => [...DEFAULT_REMINDER_OFFSETS] },
    },
    // เตือนให้บันทึกน้ำตาลวันนี้ (เฉพาะผู้ป่วย) — ค่าต้นแบบปิด ผู้ใช้เปิดเอง; time = HH:mm เวลาประเทศไทย
    recordReminder: {
      enabled: { type: Boolean, default: DEFAULT_RECORD_REMINDER.enabled },
      time: { type: String, default: DEFAULT_RECORD_REMINDER.time, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    },
    // เตือนกินยา (ผู้ป่วย) / แจ้งพลาดยา (ผู้ดูแล) — ค่าต้นแบบเปิด
    medication: {
      enabled: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

export default mongoose.model('NotificationSetting', notificationSettingSchema);