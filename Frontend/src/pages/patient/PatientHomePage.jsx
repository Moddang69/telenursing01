import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Video, Calendar, CalendarDays, UtensilsCrossed, Activity, Droplet, Gauge, Footprints,
  ChevronRight, CalendarPlus, UserRound, ClipboardList,
} from 'lucide-react';
import { appointmentService } from '../../services/appointmentService.js';
import { healthService } from '../../services/healthService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import HealthOverview from '../../components/common/HealthOverview.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingState from '../../components/common/LoadingState.jsx';
import ErrorState from '../../components/common/ErrorState.jsx';
import RescheduleRequest from '../../components/patient/RescheduleRequest.jsx';
import TodayMedsPanel from '../../components/medication/TodayMedsPanel.jsx';
import CriticalAlertCard from '../../components/patient/CriticalAlertCard.jsx';
import RecordReminder from '../../components/patient/RecordReminder.jsx';
import { downloadIcs } from '../../utils/calendar.js';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { APPOINTMENT_STATUS } from '../../constants/statuses.js';
import { ROUTES } from '../../constants/routes.js';
import { appointmentStatusLabel, formatThaiDate, greetingForNow } from '../../utils/displayLabels.js';
import './PatientHomePage.css';
import { uiLocale } from '../../i18n/locale.js';

const QUICK_ACTIONS = [
  { tab: 'smbg', label: 'บันทึกน้ำตาล', icon: Droplet },
  { tab: 'bp', label: 'บันทึกความดัน', icon: Gauge },
  { tab: 'meal', label: 'บันทึกอาหาร', icon: UtensilsCrossed },
  { tab: 'exercise', label: 'ออกกำลังกาย', icon: Footprints },
];

export default function PatientHomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [appointment, setAppointment] = useState(undefined);
  const [health, setHealth] = useState(null);
  const [meals, setMeals] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = React.useCallback(() => {
    setLoading(true);
    setError(false);
    Promise.all([
      appointmentService.getUpcomingAppointment(),
      healthService.getSmbg(),
      healthService.getBloodPressure(),
      healthService.getHbA1c(),
      healthService.getLdl(),
      healthService.getMeals(),
      healthService.getExercises(),
    ])
      .then(([apt, smbg, bp, hba1c, ldl, mealList, exerciseList]) => {
        setAppointment(apt);
        setHealth({ smbg, bp, hba1c, ldl });
        setMeals(mealList.slice(-3).reverse());
        setExercises(exerciseList.slice(-3).reverse());
      })
      .catch((err) => {
        console.error('PatientHomePage load error:', err);
        setError(true);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (error) return <ErrorState message="ไม่สามารถโหลดข้อมูลหน้าหลักได้" onRetry={load} />;
  if (loading || !health) return <LoadingState />;

  const firstName = user?.firstName || user?.name?.split(' ')[0] || '';
  const today = new Date().toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="patient-home">
      <header className="greeting">
        <h2 className="greeting-title">{greetingForNow()}{firstName ? ` คุณ${firstName}` : ''}</h2>
        <p className="greeting-sub">{today}</p>
      </header>

      <CriticalAlertCard health={health} patientId={user?.roleRefId} hasAssignment={user?.hasAssignment} />
      <RecordReminder smbg={health.smbg} />

      <div className="dash-grid">
        {/* ---- คอลัมน์หลัก ---- */}
        <div className="dash-col">
          <section className="panel appointment-panel order-1" aria-labelledby="home-appointment">
            <div className="panel-head">
              <h3 className="panel-title" id="home-appointment"><CalendarDays size={22} aria-hidden="true" />การนัดหมายที่จะถึง</h3>
            </div>
            {appointment ? (
              <div className="appointment-card">
                <p className="appointment-date">{formatThaiDate(appointment.date, { weekday: 'long', day: 'numeric', month: 'long' })} เวลา {appointment.time} น.</p>
                <p className="appointment-meta"><UserRound size={18} aria-hidden="true" /> พยาบาล {appointment.nurseName}</p>
                <p className="appointment-meta"><ClipboardList size={18} aria-hidden="true" /> {appointment.reason}</p>
                <div className="appointment-foot">
                  <StatusBadge status="NORMAL" text={appointmentStatusLabel(appointment.status)} />
                  <RescheduleRequest appointment={appointment} patientId={user?.roleRefId} onChanged={load} />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => downloadIcs({ id: appointment.id, title: `นัดพบพยาบาล ${appointment.nurseName}`, date: appointment.date, time: appointment.time, description: appointment.reason })}
                  >
                    <CalendarPlus size={20} aria-hidden="true" /> เพิ่มลงปฏิทิน
                  </button>
                  {appointment.status !== APPOINTMENT_STATUS.COMPLETED && (
                    <button className="btn-primary btn-large" onClick={() => navigate('/patient/pre-consult-check')}>
                      <Video size={20} aria-hidden="true" /> เข้าห้องรอ
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <EmptyState icon={<Calendar size={48} />} title="ยังไม่มีนัดหมาย" description="เมื่อพยาบาลนัดหมายท่าน จะแสดงผลที่นี่" />
            )}
          </section>

          <section className="panel order-3" aria-labelledby="home-overview">
            <div className="panel-head">
              <h3 className="panel-title" id="home-overview"><Activity size={22} aria-hidden="true" />ภาพรวมข้อมูลสุขภาพ</h3>
            </div>
            <HealthOverview health={health} />
          </section>
        </div>

        {/* ---- คอลัมน์ข้าง ---- */}
        <div className="dash-col">
          <section className="panel order-2" aria-labelledby="home-quick">
            <div className="panel-head">
              <h3 className="panel-title" id="home-quick">บันทึกข้อมูลวันนี้</h3>
            </div>
            <div className="quick-actions">
              {QUICK_ACTIONS.map(({ tab, label, icon: Icon }) => (
                <button key={tab} type="button" className="quick-action" onClick={() => navigate(`${ROUTES.PATIENT_HEALTH_LOG}?tab=${tab}`)}>
                  <span className="quick-action-icon" aria-hidden="true"><Icon size={24} /></span>
                  {label}
                </button>
              ))}
            </div>
          </section>

          <TodayMedsPanel patientId={user?.roleRefId} to={ROUTES.PATIENT_MEDICATIONS} className="order-2" />

          <section className="panel order-5" aria-labelledby="home-meals">
            <div className="panel-head">
              <h3 className="panel-title" id="home-meals"><UtensilsCrossed size={22} aria-hidden="true" />อาหารล่าสุด</h3>
              <button type="button" className="panel-link" onClick={() => navigate(`${ROUTES.PATIENT_HEALTH_LOG}?tab=meal`)}>เพิ่ม<ChevronRight size={18} aria-hidden="true" /></button>
            </div>
            {meals.length === 0 ? (
              <p className="list-row-sub">ยังไม่มีข้อมูลการรับประทานอาหาร</p>
            ) : (
              <ul className="list-plain">
                {meals.map((m, i) => (
                  <li key={i} className="list-row">
                    <span className="list-row-body">
                      <span className="list-row-title" style={{ display: 'block' }}>{m.meal}</span>
                      <span className="list-row-sub" style={{ display: 'block' }}>{formatThaiDate(m.date)} · {m.description}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel order-6" aria-labelledby="home-exercise">
            <div className="panel-head">
              <h3 className="panel-title" id="home-exercise"><Footprints size={22} aria-hidden="true" />ออกกำลังกายล่าสุด</h3>
              <button type="button" className="panel-link" onClick={() => navigate(`${ROUTES.PATIENT_HEALTH_LOG}?tab=exercise`)}>เพิ่ม<ChevronRight size={18} aria-hidden="true" /></button>
            </div>
            {exercises.length === 0 ? (
              <p className="list-row-sub">ยังไม่มีข้อมูลการออกกำลังกาย</p>
            ) : (
              <ul className="list-plain">
                {exercises.map((ex, i) => (
                  <li key={i} className="list-row">
                    <span className="list-row-body">
                      <span className="list-row-title" style={{ display: 'block' }}>{ex.activity}</span>
                      <span className="list-row-sub" style={{ display: 'block' }}>{formatThaiDate(ex.date)} · {ex.duration} นาที, {ex.distance} กม.</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
