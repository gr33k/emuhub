type ControllerFamily = '8bitdo' | 'xbox' | 'playstation';

type DiagramLabel = {
  value: string;
  x: number;
  y: number;
  color: string;
  size?: number;
  shadow?: boolean;
};

const playStationButtons = [
  { shape: 'triangle', x: 1366, y: 184, color: '#40a78d' },
  { shape: 'square', x: 1267, y: 276, color: '#9470ae' },
  { shape: 'circle', x: 1462, y: 276, color: '#c75d76' },
  { shape: 'cross', x: 1366, y: 373, color: '#4d91c6' },
] as const;

function PlayStationSymbol({ shape, x, y, color }: (typeof playStationButtons)[number]) {
  const shared = { fill: 'none', stroke: color, strokeWidth: 9, strokeLinejoin: 'round' as const };
  if (shape === 'triangle') return <path d={`M ${x} ${y - 35} L ${x + 35} ${y + 30} L ${x - 35} ${y + 30} Z`} {...shared} />;
  if (shape === 'square') return <rect x={x - 32} y={y - 32} width="64" height="64" rx="4" {...shared} />;
  if (shape === 'circle') return <circle cx={x} cy={y} r="32" {...shared} />;
  return <path d={`M ${x - 27} ${y - 27} L ${x + 27} ${y + 27} M ${x + 27} ${y - 27} L ${x - 27} ${y + 27}`} {...shared} strokeLinecap="round" />;
}

const diagrams: Record<ControllerFamily, { image: string; name: string; labels: DiagramLabel[] }> = {
  '8bitdo': {
    image: '/help-pad-sn30.webp',
    name: '8BitDo SN30 Pro',
    labels: [
      { value: 'X', x: 1366, y: 289, color: '#292047' },
      { value: 'Y', x: 1243, y: 407, color: '#292047' },
      { value: 'A', x: 1517, y: 394, color: '#fff7ff', shadow: true },
      { value: 'B', x: 1397, y: 517, color: '#fff7ff', shadow: true },
      { value: 'L2', x: 398, y: 105, color: '#fff', size: 52, shadow: true },
      { value: 'L1', x: 398, y: 151, color: '#293043', size: 52 },
      { value: 'R2', x: 1390, y: 105, color: '#fff', size: 52, shadow: true },
      { value: 'R1', x: 1390, y: 151, color: '#293043', size: 52 },
    ],
  },
  xbox: {
    image: '/help-pad-xbox.webp',
    name: 'Xbox controller',
    labels: [
      { value: 'Y', x: 1278, y: 188, color: '#fff' },
      { value: 'X', x: 1185, y: 278, color: '#fff' },
      { value: 'B', x: 1370, y: 278, color: '#fff' },
      { value: 'A', x: 1278, y: 371, color: '#fff' },
      { value: 'L2', x: 486, y: 52, color: '#fff', size: 52, shadow: true },
      { value: 'L1', x: 486, y: 112, color: '#fff', size: 52, shadow: true },
      { value: 'R2', x: 1288, y: 52, color: '#fff', size: 52, shadow: true },
      { value: 'R1', x: 1288, y: 112, color: '#fff', size: 52, shadow: true },
    ],
  },
  playstation: {
    image: '/help-pad-playstation.webp',
    name: 'PlayStation controller',
    labels: [
      { value: 'L2', x: 433, y: 44, color: '#fff', size: 52, shadow: true },
      { value: 'L1', x: 433, y: 104, color: '#2f3443', size: 52 },
      { value: 'R2', x: 1341, y: 44, color: '#fff', size: 52, shadow: true },
      { value: 'R1', x: 1341, y: 104, color: '#2f3443', size: 52 },
    ],
  },
};

export function ControllerDiagram({ family }: { family: ControllerFamily }) {
  const diagram = diagrams[family];
  const faceDescription = family === 'playstation' ? 'triangle top, square left, circle right, cross bottom' : family === 'xbox' ? 'Y top, X left, B right, A bottom' : 'X top, Y left, A right, B bottom';
  return <svg className="help-controller-diagram" viewBox="0 0 1774 887" role="img" aria-label={`${diagram.name} button positions: ${faceDescription}; D-pad, sticks, and L1, L2, R1, R2 shoulder buttons`}>
    <image href={diagram.image} x="0" y="0" width="1774" height="887" />
    {family === 'playstation' && playStationButtons.map((button) => <PlayStationSymbol key={button.shape} {...button} />)}
    {diagram.labels.map(({ value, x, y, color, size = 78, shadow }, index) => <text
      key={`${value}-${index}`}
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="central"
      fill={color}
      fontFamily="Arial, Helvetica, sans-serif"
      fontSize={size}
      fontWeight="800"
      paintOrder="stroke"
      stroke={shadow ? 'rgba(0,0,0,.35)' : 'none'}
      strokeWidth={shadow ? 8 : 0}
    >{value}</text>)}
  </svg>;
}
