import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserCheck, Users, CalendarClock, BellRing, AlertOctagon, Video, ChevronRight, CalendarDays } from 'lucide-react';
import { nurseService } from '../../services/nurseService.js';
import { appointmentService } from '../../services/appointmentService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import PendingReviews from '../../components/nurse/PendingReviews.jsx';
import PatientListCard from '../../components/nurse/PatientListCard.jsx';
import LoadingState from '../../components/common/LoadingState.jsx';
import ErrorState from '../../components/common/ErrorState.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { ROUTES } from '../../constants/routes.js';
import { greetingForNow } from '../../utils/displayLabels.js';
import './NurseHomePage.css';

export default function NurseHomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [patients, setPatients] = useState(null);
  const [queue, setQueue] = useState([]);
  const [error, setError] = useState(false);

  const load = React.useCallback(() => {
    setError(false);
    Promise.all([nurseService.getDashboardSummary(), nurseService.getAssignedPatients()])
      .then(([s, p]) => { setSummary(s); setPatients(p); })
      .catch((err) => {
        console.error('NurseHomePage load error:', err);
        setError(true);
      });
    // คิวนัดหมายเป็นข้อมูลเสริม — โหลดไม่สำเร็จก็ไม่ทำให้หน้าหลักล้ม
    appointmentService.getQueueGroupedByDay()
      .then((groups) => setQueue(Object.entries(groups || {}).flatMap(([day, list]) => list.map((a) => ({ ...a, day }))).slice(0, 4)))
      .catch(() => setQueue([]));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (error) return <ErrorState message="ไม่สามารถโหลดข้อมูลหน้าหลักได้" onRetry={load} />;
  if (!summary || !patients) return <LoadingState />;

  const needAttention = patients.filter((p) => p.alertSeverity && p.alertSeverity !== 'NORMAL');
  const others = patients.filter((p) => !p.alertSeverity || p.alertSeverity === 'NORMAL');

  const tiles = [
    { label: 'ผู้ป่วยทั้งหมด', value: summary.totalPatients, icon: Users },
    { label: 'นัดหมายวันนี้', value: summary.todaysAppointments, icon: CalendarClock },
    { label: 'Alert ที่ต้องติดตาม', value: summary.activeAlerts, icon: BellRing, tone: 'warn' },
    { label: 'เคสวิกฤต', value: summary.criticalCases, icon: AlertOctagon, tone: 'critical' },
  ];

  return (
    <div className="nurse-home">
      <header className="greeting">
        <h2 className="greeting-title">{greetingForNow()}{user?.firstName ? ` พยาบาล${user.firstName}` : ''}</h2>
        <p className="greeting-sub">ภาพรวมผู้ป่วยในความดูแลของคุณวันนี้</p>
      </header>

      <PendingReviews />

      <div className="stat-grid nurse-stats">
        {tiles.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className={`stat-tile stat-tile--${tone || 'normal'}`}>
            <span className="stat-tile-icon" aria-hidden="true"><Icon size={22} /></span>
            <p className="stat-tile-label">{label}</p>
            <p className="stat-tile-value">{value ?? 0}</p>
          </div>
        ))}
      </div>

      <div className="dash-grid nurse-grid">
        <div className="dash-col">
          <section className="panel order-1" aria-labelledby="nh-attention">
            <div className="panel-head">
              <h3 className="panel-title" id="nh-attention"><BellRing size={22} aria-hidden="true" />ผู้ป่วยที่ต้องติดตาม</h3>
            </div>
            {needAttention.length === 0 ? (
              <p className="list-row-sub">ไม่มีผู้ป่วยที่ต้องติดตามเป็นพิเศษในขณะนี้</p>
            ) : (
              <div className="patient-card-list">{needAttention.map((p) => <PatientListCard key={p.patientId} patient={p} />)}</div>
            )}
          </section>

          <section className="panel order-3" aria-labelledby="nh-all">
            <div className="panel-head">
              <h3 className="panel-title" id="nh-all"><UserCheck size={22} aria-hidden="true" />ผู้ป่วยในความดูแล</h3>
              <button type="button" className="panel-link" onClick={() => navigate(ROUTES.NURSE_PATIENTS)}>ดูทั้งหมด<ChevronRight size={18} aria-hidden="true" /></button>
            </div>
            {patients.length === 0 ? (
              <EmptyState icon={UserCheck} title="ยังไม่มีผู้ป่วยในความดูแล" />
            ) : others.length === 0 ? (
              <p className="list-row-sub">ผู้ป่วยทุกคนอยู่ในรายการที่ต้องติดตามด้านบน</p>
            ) : (
              <div className="patient-card-list">{others.slice(0, 5).map((p) => <PatientListCard key={p.patientId} patient={p} />)}</div>
            )}
          </section>
        </div>

        <div className="dash-col">
          <section className="panel order-2" aria-labelledby="nh-queue">
            <div className="panel-head">
              <h3 className="panel-title" id="nh-queue"><CalendarDays size={22} aria-hidden="true" />นัดหมายที่จะถึง</h3>
              <button type="button" className="panel-link" onClick={() => navigate(ROUTES.NURSE_APPOINTMENTS)}>ทั้งหมด<ChevronRight size={18} aria-hidden="true" /></button>
            </div>
            {queue.length === 0 ? (
              <p className="list-row-sub">ยังไม่มีนัดหมาย</p>
            ) : (
              <ul className="list-plain">
                {queue.map((a) => (
                  <li key={a.id} className="list-row">
                    <span className="list-row-icon" aria-hidden="true"><Video size={20} /></span>
                    <span className="list-row-body">
                      <span className="list-row-title" style={{ display: 'block' }}>{a.patientName}</span>
                      <span className="list-row-sub" style={{ display: 'block' }}>{a.day} · {a.time} น.</span>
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
