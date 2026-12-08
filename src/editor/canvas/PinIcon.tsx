import type {GraphPortType} from '@/core/document';
import {pinPolygon, pinShape} from '@/editor/canvas/node-style';

/** DOM 노드의 핀. 캔버스의 `drawPin` 과 같은 모양이다(이어진 핀은 채우고 빈 핀은 테두리만). */
export default function PinIcon({
  type,
  linked,
  size = 12,
}: {
  type: GraphPortType;
  linked: boolean;
  size?: number;
}) {
  const r = size / 2 - 1.5;
  const points = pinPolygon(pinShape(type), r);
  const color = `var(--graph-pin-${type})`;
  const paint = {
    fill: linked ? color : 'var(--graph-node-surface)',
    stroke: color,
    strokeWidth: 1.5,
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`}
      aria-hidden
      data-pin-type={type}
      data-linked={linked || undefined}
      className="shrink-0"
    >
      {points.length === 0 ? (
        <circle r={r} {...paint} />
      ) : (
        <polygon points={points.map(([x, y]) => `${x},${y}`).join(' ')} {...paint} />
      )}
    </svg>
  );
}
