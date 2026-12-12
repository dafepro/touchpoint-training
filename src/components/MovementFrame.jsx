// Each still uses the same view and ground line so a player can compare positions.
import TacticalFrame from './TacticalFrame.jsx'

const ink = '#344b3a'
const active = '#ad4826'
const far = '#87998a'

function Line({ d, color = ink, width = 4 }) {
  return <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
}

function Motion({ d, head }) {
  return <g stroke={active} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} strokeDasharray="3 3" /><path d={head} />
  </g>
}

function Head({ x, y }) {
  return <circle cx={x} cy={y} r="4.5" fill={ink} />
}

function Bridge({ pose }) {
  const lifted = pose === 'bridge-lift'
  return <>
    <Head x={18} y={44} />
    <Line d={lifted ? 'M46 32 L58 23 L69 45 H75' : 'M48 46 L58 25 L69 45 H75'} color={far} width={3} />
    <Line d={lifted ? 'M26 46 L46 32' : 'M26 46 L48 46'} width={6} />
    <Line d={lifted ? 'M46 32 L61 25 L73 47 H79' : 'M48 46 L62 29 L73 47 H79'} />
    <Line d="M29 46 L46 48" color={far} width={3} />
    <circle cx={lifted ? 46 : 48} cy={lifted ? 32 : 46} r="2.2" fill={active} />
    {pose === 'bridge-lift' && <Motion d="M40 34 L40 22" head="M37 25 L40 21 L43 25" />}
    {pose === 'bridge-lower' && <Motion d="M43 27 L43 40" head="M40 36 L43 41 L46 36" />}
  </>
}

function Hops({ pose }) {
  const up = pose === 'hop-lift', land = pose === 'hop-land'
  const y = up ? -7 : land ? 2 : 0
  return <>
    <g transform={`translate(0 ${y})`}>
      <Head x={45} y={11} />
      <Line d="M45 18 L45 30" width={6} />
      <Line d="M42 19 L36 25 L33 21 M48 19 L54 25 L58 21" width={3} />
      <Line d={land ? 'M43 29 L37 38 L39 47 L34 47 M47 29 L53 38 L51 47 L56 47'
        : 'M43 29 L39 39 L39 49 L34 49 M47 29 L51 39 L51 49 L56 49'} />
    </g>
    {up && <Motion d="M69 45 L69 32" head="M65 36 L69 31 L73 36" />}
    {land && <Motion d="M69 32 L69 45" head="M65 41 L69 46 L73 41" />}
  </>
}

function Plank({ pose }) {
  const longLeg = 'M57 33 L70 40 L82 46 L82 50'
  const kneeForward = 'M57 33 L43 39 L57 46 L61 48'
  return <>
    <Head x={25} y={18} />
    <Line d="M32 25 L35 46 L30 48" color={far} width={3} />
    <Line d={pose === 'knee-switch' ? kneeForward : longLeg} color={pose === 'knee-switch' ? active : far} />
    <Line d="M33 25 L56 32" width={6} />
    <Line d="M33 26 L30 47 L25 48" />
    <Line d={pose === 'knee-drive' ? kneeForward : longLeg} color={pose === 'knee-drive' ? active : ink} />
    {pose !== 'plank' && <Motion d="M65 52 Q54 54 45 46" head="M45 51 L44 45 L50 45" />}
  </>
}

function WallSit({ pose }) {
  const holding = pose === 'wall-hold'
  return <>
    <Line d="M27 5 V50" color={far} width={2} />
    <Head x={34} y={holding ? 19 : 8} />
    <Line d={holding ? 'M32 26 L32 35 L52 31 L59 48 H66' : 'M32 15 L34 30 L45 37 L54 48 H61'} />
    <Line d={holding ? 'M34 26 L43 32 L50 31' : 'M34 17 L38 27 L43 30'} color={far} width={3} />
    {holding && <Motion d="M76 21 V33" head="M72 29 L76 34 L80 29" />}
    {pose === 'wall-rise' && <Motion d="M76 34 V21" head="M72 25 L76 20 L80 25" />}
  </>
}

function Ball({ x, y, r = 4 }) {
  return <g>
    <circle cx={x} cy={y} r={r} fill="#fcf4e2" stroke={active} strokeWidth="1.8" />
    <circle cx={x} cy={y} r={r / 3} fill={active} />
  </g>
}

function Foot({ x, y, raised }) {
  return <rect x={x - 4} y={y - 8} width="8" height="17" rx="4" fill={raised ? active : ink} />
}

function Taps({ pose }) {
  const left = pose === 'tap-left', right = pose === 'tap-right'
  return <>
    <Ball x={48} y={20} r={9} />
    <Foot x={left ? 46 : 34} y={left ? 25 : 39} raised={left} />
    <Foot x={right ? 50 : 62} y={right ? 25 : 39} raised={right} />
    {left && <Motion d="M31 38 Q29 29 37 22" head="M32 23 L38 21 L38 27" />}
    {right && <Motion d="M66 38 Q68 29 60 22" head="M65 23 L59 21 L59 27" />}
  </>
}

function Cone({ x, y }) {
  return <g transform={`translate(${x} ${y})`} fill={ink}>
    <path d="M-3.4 2 0-4 3.4 2Z" /><path d="M-4.5 3.5 H4.5" stroke={ink} strokeWidth="1.6" strokeLinecap="round" />
  </g>
}

function Cones({ pose }) {
  const square = ['cones-square', 'cones-center', 'cones-turn'].includes(pose)
  const cones = square ? [[23,13],[73,13],[73,43],[23,43],[48,28]] : [[20,28],[39,28],[58,28],[77,28]]
  return <>
    {cones.map(([x, y]) => <Cone key={x + ',' + y} x={x} y={y} />)}
    {pose === 'cones-weave' && <Motion d="M9 30 Q17 10 28 26 T47 28 T66 27 Q75 39 85 28" head="M79 29 L86 27 L84 34" />}
    {pose === 'cones-return' && <Motion d="M82 13 Q96 26 84 37 Q76 44 65 29 T43 29 T21 29 L10 28" head="M14 24 L9 28 L14 32" />}
    {pose === 'cones-center' && <Motion d="M16 43 Q15 32 36 24 Q47 17 55 22 T53 38" head="M52 32 L52 39 L59 35" />}
    {pose === 'cones-turn' && <Motion d="M53 38 Q65 50 77 44 Q86 36 76 30 L63 26" head="M65 31 L62 25 L69 24" />}
    <Ball x={pose === 'cones-return' ? 82 : pose === 'cones-turn' || pose === 'cones-center' ? 53 : square ? 15 : 9}
      y={pose === 'cones-return' ? 13 : pose === 'cones-turn' || pose === 'cones-center' ? 38 : square ? 43 : 30} />
  </>
}

const illustrations = { bridge: Bridge, hop: Hops, plank: Plank, knee: Plank, wall: WallSit, tap: Taps, cones: Cones }
export default function MovementFrame({ pose }) {
  if (pose?.startsWith('gate-')) return <TacticalFrame pose={pose} />
  const group = pose?.split('-')[0], Illustration = illustrations[group]
  if (!Illustration) return null
  return <svg className="qt-movement-frame" viewBox="0 0 96 58" fill="none" aria-hidden="true" focusable="false">
    {group !== 'tap' && group !== 'cones' && <path d="M9 51 H87" stroke="#bac4ae" strokeWidth="1.4" />}
    <Illustration pose={pose} />
  </svg>
}
