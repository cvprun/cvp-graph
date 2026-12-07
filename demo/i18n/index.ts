import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import {initReactI18next} from 'react-i18next';

import {graphI18n} from '@cvprun/graph';

import en from '~/i18n/locales/en.json';
import ko from '~/i18n/locales/ko.json';

/** 데모 앱의 문구 네임스페이스. */
export const DEMO_NS = 'demo';

export const SUPPORTED_LANGUAGES = ['ko', 'en'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

i18n.on('languageChanged', language => {
  document.documentElement.lang = i18n.resolvedLanguage ?? language;
});

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    // 편집기의 문구(`graphI18n`)는 그 이름공간에 따로 둔다(docs/guides/api.md 의 "문구").
    resources: {
      ko: {[DEMO_NS]: ko, [graphI18n.ns]: graphI18n.resources.ko},
      en: {[DEMO_NS]: en, [graphI18n.ns]: graphI18n.resources.en},
    },
    ns: [DEMO_NS, graphI18n.ns],
    defaultNS: DEMO_NS,
    fallbackLng: 'en',
    supportedLngs: [...SUPPORTED_LANGUAGES],
    // 브라우저의 `ko-KR` · `en-US` 를 `ko` · `en` 으로 읽는다.
    load: 'languageOnly',
    nonExplicitSupportedLngs: true,
    interpolation: {escapeValue: false},
    // 문구가 번들 안에 있다. 첫 화면부터 번역되도록 동기로 초기화한다.
    initAsync: false,
    react: {useSuspense: false},
    detection: {order: ['localStorage', 'navigator'], caches: ['localStorage']},
  });

export {i18n};
