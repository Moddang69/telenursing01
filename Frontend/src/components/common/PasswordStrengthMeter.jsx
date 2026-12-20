import React from 'react';
import { getPasswordStrength } from '../../utils/validators.js';
import './PasswordStrengthMeter.css';

const LABELS = ['อ่อนมาก', 'อ่อน', 'พอใช้', 'ดี', 'แข็งแรง'];
const COLORS = ['var(--color-danger)', 'var(--color-high)', 'var(--color-warning)', 'var(--color-normal)', 'var(--color-primary-dark)'];

export default function PasswordStrengthMeter({ password }) {
  const score = getPasswordStrength(password);
  if (!password) return null;

  return (
    <div className="password-strength" aria-live="polite">
      <div className="password-strength-bars">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="strength-bar"
            style={{ background: i < score ? COLORS[score] : 'var(--color-border)' }}
          />
        ))}
      </div>
      <span className="strength-label" style={{ color: COLORS[score] }}>
        ความปลอดภัย: {LABELS[score]}
      </span>
    </div>
  );
}