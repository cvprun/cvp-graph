import type {SVGProps} from 'react';

/**
 * 실행(exec) 핀. 오른쪽을 가리키는 오각형이고 색은 `currentColor` 다. app.cvp.run 의
 * `assets/icones/ExecPin.svg`(vite-plugin-svgr 로 불러온 것)를 컴포넌트로 옮겼다.
 */
export default function ExecPinIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      data-pin="exec"
      {...props}
    >
      <path
        d="M3 3H11L21 12L11 21H3Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
