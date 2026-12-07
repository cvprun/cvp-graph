import type {SVGProps} from 'react';

/**
 * 값(data) 핀. 채운 원이고 색은 `currentColor`(포트 타입 색)다. app.cvp.run 의 `assets/icones/DataPin.svg` 를
 * 컴포넌트로 옮겼다.
 */
export default function DataPinIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      data-pin="data"
      {...props}
    >
      <circle cx="12" cy="12" r="10" fill="currentColor" />
    </svg>
  );
}
