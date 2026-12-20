import { setCurrentLanguage } from './locale.js';
import { registerDictionary, setTranslatorLanguage } from './translator.js';

let loaded = false;
/** โหลดพจนานุกรมอังกฤษแบบ lazy (ครั้งแรกที่เลือกภาษาอังกฤษ) แล้วสลับภาษา */
export async function applyLanguage(lang) {
  setCurrentLanguage(lang);
  document.documentElement.setAttribute('lang', lang === 'en' ? 'en' : 'th');
  if (lang === 'en' && !loaded) {
    const mod = await import('./en/index.js');
    registerDictionary(mod.default);
    loaded = true;
  }
  setTranslatorLanguage(lang);
}
