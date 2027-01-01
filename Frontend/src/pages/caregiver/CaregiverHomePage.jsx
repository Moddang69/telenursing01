import React, { useEffect, useState, useCallback } from 'react';
import { useOutletContext, useNavigate } from 'react-router-dom';
import { Video, Calendar, CalendarDays, UtensilsCrossed, Activity, Footprints, UserRound, ClipboardList, ChevronRight } from 'lucide-react';
import { healthService } from '../../services/healthService.js';
import { appointmentService } from '../../services/appointmentService.js';
import HealthOverview from '../../components/common/HealthOverview.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingState from '../../components/common/LoadingState.jsx';
import ErrorState from '../../components/common/ErrorState.jsx';
import TodayMedsPanel from '../../components/medication/TodayMedsPanel.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { ROUTES } from '../../constants/routes.js';
import { appointmentStatusLabel, formatThaiDate } from '../../utils/displayLabels.js';
import '../patient/PatientHomePage.css';

export default function CaregiverHomePage() {
  const { link } = useOutletContext();
  const navigate = useNavigate();
  const [health, setHealth] = useState(null);
  const [appointment, setAppointment] = useState(undefined);
  const [meals, setMeals] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    const patientId = link.patientId;
    setError(false);
    Promise.all([
      healthService.getSmbg(patientId),
      healthService.getBloodPressure(patientId),
      healthService.getHbA1c(patientId),
      healthService.getLdl(patientId),
      appointmentService.getUpcomingAppointment(patientId),
      healthService.getMeals(patientId),
      healthService.getExercises(patientId),
    ])
      .then(([smbg, bp, hba1c, ldl, apt, mealList, exerciseList]) => {
        setHealth({ smbg, bp, hba1c, ldl });
        setAppointment(apt);
        setMeals(mealList.slice(-3).reverse());
        setExercises(exerciseList.slice(-3).reverse());
      })
      .catch((err) => {
        console.error('CaregiverHomePage load error:', err);
        setError(true);
      });
  }, [link.patientId]);

  useEffect(() => { load(); }, [load]);

  if (error) return <ErrorState message="ไม่สามารถโหลดข้อมูลผู้ป่วยได้" onRetry={load} />;
  if (!health) return <LoadingState />;

  return (
    <div className="patient-home">
      <header className="greeting">
        <h2 className="greeting-title">ข้อมูลสุขภาพของ {link.patientName}</h2>
        <p className="greeting-sub">คุณกำลังดูข้อมูลในฐานะผู้ดูแล</p>
      </header>

      <div className="dash-grid">
        <div className="dash-col">
          <section className="panel order-1" aria-labelledby="cg-appointment">
            <div className="panel-head">
              <h3 className="panel-title" id="cg-appointment"><CalendarDays size={22} aria-hidden="true" />การนัดหมายที่จะถึง</h3>
            </div>
            {appointment ? (
              <div className="appointment-card">
                <p className="appointment-date">{formatThaiDate(appointment.date, { weekday: 'long', day: 'numeric', month: 'long' })} เวลา {appointment.time} น.</p>
                <p className="appointment-meta"><UserRound size={18} aria-hidden="true" /> พยาบาล {appointment.nurseName}</p>
                {appointment.reason && <p className="appointment-meta"><ClipboardList size={18} aria-hidden="true" /> {appointment.reason}</p>}
                <div className="appointment-foot">
                  <StatusBadge status="NORMAL" text={appointmentStatusLabel(appointment.status)} />
                  {appointment.status !== 'COMPLETED' && (
                    <button className="btn-primary btn-large" onClick={() => navigate(ROUTES.PATIENT_PRE_CONSULT_CHECK)}>
                      <Video size={20} aria-hidden="true" /> เข้าห้องปรึกษาแทนผู้ป่วย
                    </button>
                  )}
                </div>
                <p className="form-hint">ระบบจะพาตรวจอุปกรณ์และกรอกแบบสอบถามก่อนเข้าห้องรอ</p>
              </div>
            ) : (
              <EmptyState icon={Calendar} title="ยังไม่มีนัดหมาย" />
            )}
          </section>

          {/* ดูข้อมูลสุขภาพได้เหมือนผู้ป่วยเสมอ (ไม่มีการจำกัดสิทธิ์แยกต่างหากอีกต่อไป) */}
          <section className="panel order-2" aria-labelledby="cg-overview">
            <div className="panel-head">
              <h3 className="panel-title" id="cg-overview"><Activity size={22} aria-hidden="true" />ภาพรวมข้อมูลสุขภาพ</h3>
              <button type="button" className="panel-link" onClick={() => navigate(ROUTES.CAREGIVER_HEALTH_LOG)}>บันทึกสุขภาพ<ChevronRight size={18} aria-hidden="true" /></button>
            </div>
            <HealthOverview health={health} />
          </section>
        </div>

        <div className="dash-col">
          <TodayMedsPanel patientId={link.patientId} to={ROUTES.CAREGIVER_MEDICATIONS} className="order-3" />

          <section className="panel order-3" aria-labelledby="cg-meals">
            <div className="panel-head">
              <h3 className="panel-title" id="cg-meals"><UtensilsCrossed size={22} aria-hidden="true" />อาหารล่าสุด</h3>
            </div>
            {meals.length === 0 ? <p className="list-row-sub">ยังไม่มีข้อมูล</p> : (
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

          <section className="panel order-4" aria-labelledby="cg-exercise">
            <div className="panel-head">
              <h3 className="panel-title" id="cg-exercise"><Footprints size={22} aria-hidden="true" />ออกกำลังกายล่าสุด</h3>
            </div>
            {exercises.length === 0 ? <p className="list-row-sub">ยังไม่มีข้อมูล</p> : (
              <ul className="list-plain">
                {exercises.map((ex, i) => (
                  <li key={i} className="list-row">
                    <span className="list-row-body">
                      <span className="list-row-title" style={{ display: 'block' }}>{ex.activity}</span>
                      <span className="list-row-sub" style={{ display: 'block' }}>{formatThaiDate(ex.date)}</span>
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
