import React, { createContext, useContext, useState, useEffect } from 'react';
import { applyLanguage } from '../i18n/index.js';

const AccessibilityContext = createContext(null);

const FONT_SIZE_OPTIONS = Object.freeze({ SMALL: 'small', MEDIUM: 'medium', LARGE: 'large' });
const THEME_OPTIONS = Object.freeze({ LIGHT: 'light', DARK: 'dark' });
const LANGUAGE_OPTIONS = Object.freeze({ TH: 'th', EN: 'en' });
const STORAGE_KEY = 'telenursing_accessibility_prefs';

export function AccessibilityProvider({ children }) {
  const [fontSize, setFontSize] = useState(FONT_SIZE_OPTIONS.MEDIUM);
  const [theme, setTheme] = useState(THEME_OPTIONS.LIGHT);
  const [language, setLanguage] = useState(LANGUAGE_OPTIONS.TH);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      if (saved.fontSize) setFontSize(saved.fontSize);
      if (saved.theme) setTheme(saved.theme);
      if (saved.language === 'en') setLanguage('en');
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-font-size', fontSize);
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ fontSize, theme, language }));
  }, [fontSize, theme, language]);

  // สลับภาษาแสดงผล (ไทย/อังกฤษ) — เก็บค่าเดียวกับธีมและขนาดตัวอักษร
  useEffect(() => { applyLanguage(language); }, [language]);

  const value = { fontSize, setFontSize, theme, setTheme, language, setLanguage, FONT_SIZE_OPTIONS, THEME_OPTIONS, LANGUAGE_OPTIONS };
  return <AccessibilityContext.Provider value={value}>{children}</AccessibilityContext.Provider>;
}

export function useAccessibility() {
  const ctx = useContext(AccessibilityContext);
  if (!ctx) throw new Error('useAccessibility must be used within AccessibilityProvider');
  return ctx;
}