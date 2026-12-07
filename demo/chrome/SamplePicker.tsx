import {useState} from 'react';

import {Loader2} from 'lucide-react';
import {useTranslation} from 'react-i18next';

import {REPOSITORY_URL} from '~/chrome/TopBar';
import {sampleUrl, type DemoSample} from '~/intake/demo-samples';

/** 견본의 라이선스 안내(이 저장소의 파일). */
export const SAMPLES_LICENSE_URL = `${REPOSITORY_URL}/blob/main/public/samples/LICENSES.md`;

export interface SamplePickerProps {
  samples: readonly DemoSample[];
  /** 견본을 받아 연다. 끝날 때까지 카드가 도는 표시를 보이고 다른 카드를 막는다. */
  onPick: (sample: DemoSample) => Promise<void>;
}

/** 빈 화면의 "견본으로 해 보기": 견본마다 미리보기 · 이름 · 설명 · 크기 카드와 라이선스 링크. */
export default function SamplePicker({samples, onPick}: SamplePickerProps) {
  const {t, i18n} = useTranslation();
  const [loading, setLoading] = useState<string | null>(null);
  const size = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: 'unit',
    unit: 'kilobyte',
    maximumFractionDigits: 1,
  });

  const pick = (sample: DemoSample) => {
    setLoading(sample.id);
    void onPick(sample).finally(() => setLoading(null));
  };

  return (
    <section
      aria-labelledby="demo-samples-title"
      className="flex w-full flex-col gap-3"
    >
      <h2
        id="demo-samples-title"
        className="text-center text-sm font-medium text-muted-foreground"
      >
        {t('demoSamples.title')}
      </h2>
      {/* 한 줄에 두 장 너비로 놓는다(넓은 창은 네 장). */}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {samples.map(sample => (
          <li
            key={sample.id}
            className="flex flex-col overflow-hidden rounded-lg border bg-card break-keep text-card-foreground"
          >
            <button
              type="button"
              disabled={loading !== null}
              aria-busy={loading === sample.id}
              onClick={() => pick(sample)}
              className="flex flex-1 cursor-pointer flex-col text-left transition-colors hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default disabled:opacity-60"
            >
              <img
                src={sampleUrl(sample.thumb)}
                alt=""
                loading="lazy"
                className="h-28 w-full bg-muted object-cover"
              />
              <span className="flex flex-col gap-1 p-3">
                <span className="flex items-center gap-2 text-sm font-medium">
                  {t(`demoSamples.sets.${sample.id}.name`)}
                  {loading === sample.id && (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {t(`demoSamples.sets.${sample.id}.description`)}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {loading === sample.id
                    ? t('demoSamples.loading')
                    : t('demoSamples.meta', {
                        count: sample.nodes,
                        size: size.format(sample.bytes / 1000),
                      })}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <a
        href={SAMPLES_LICENSE_URL}
        target="_blank"
        rel="noreferrer"
        className="self-center text-xs text-muted-foreground hover:text-foreground hover:underline"
      >
        {t('demoSamples.license')}
      </a>
    </section>
  );
}
