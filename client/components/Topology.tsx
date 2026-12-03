import { Boxes } from 'lucide-react'
import type { Agent } from '../../shared/contracts'
import { agentGlyph } from '../ui'

const nodes = [
  { role: 'planner', x: 130, y: 47 },
  { role: 'developer', x: 380, y: 47 },
  { role: 'designer', x: 86, y: 120 },
  { role: 'tester', x: 411, y: 122 },
  { role: 'reviewer', x: 259, y: 165 },
]
function Tile({ x, y, r, main = false }: { x: number; y: number; r: number; main?: boolean }) {
  const h = r * 0.46
  const drop = main ? 8 : 5
  return (
    <g transform={'translate(' + x + ' ' + y + ')'} className={main ? 'hub-tile' : 'node-tile'}>
      <path
        d={`M ${-r} 0 L 0 ${h} L ${r} 0 v ${drop} L 0 ${h + drop} L ${-r} ${drop} Z`}
        fill={main ? '#332a57' : '#242433'}
        stroke={main ? '#8d77d7' : '#505064'}
      />
      <path
        d={`M ${-r} 0 L 0 ${-h} L ${r} 0 L 0 ${h} Z`}
        fill={main ? 'url(#hub-face)' : '#282936'}
        stroke={main ? '#bdadff' : '#69687f'}
      />
      <path d={`M 0 ${h} v ${drop}`} stroke="#6c637d" />
    </g>
  )
}
export function Topology({ agents }: { agents: Agent[] }) {
  const hub = { x: 254, y: 92 }
  return (
    <svg
      className="topology"
      viewBox="0 0 500 192"
      role="img"
      aria-label="Local orchestration network connecting available agent roles"
    >
      <defs>
        <pattern id="iso-grid" width="54" height="25" patternUnits="userSpaceOnUse">
          <path
            d="M0 12.5 27 0 54 12.5 27 25Z"
            fill="none"
            stroke="#72698e"
            strokeWidth=".65"
            opacity=".36"
          />
        </pattern>
        <linearGradient id="hub-face" x2="1" y2="1">
          <stop stopColor="#8a71d4" />
          <stop offset="1" stopColor="#554282" />
        </linearGradient>
        <radialGradient id="grid-fade">
          <stop offset="0.15" stopColor="white" />
          <stop offset="1" stopColor="black" />
        </radialGradient>
        <mask id="fade">
          <ellipse cx="258" cy="102" rx="290" ry="136" fill="url(#grid-fade)" />
        </mask>
      </defs>
      <rect width="500" height="192" fill="url(#iso-grid)" mask="url(#fade)" />
      <g fill="none" stroke="#81739e" strokeWidth="1.4" strokeLinejoin="round">
        <path d="M254 98 202 73 181 83 130 59M254 98 302 75 323 85 380 58M254 98 196 125 157 107 86 138M254 98 295 117 330 101 411 138M254 98 209 120 259 143 259 168" />
      </g>
      {nodes.map(({ role, x, y }) => {
        const agent = agents.find((a) => a.systemRole === role)
        const Icon = agentGlyph[agent?.icon ?? 'bot']
        return (
          <g key={role} opacity={agent?.enabled ? 1 : 0.46}>
            <title>
              {agent?.name ?? role} · {agent?.status ?? 'Unavailable'}
            </title>
            <Tile x={x} y={y + 6} r={29} />
            <Tile x={x} y={y} r={29} />
            <g transform={`translate(${x} ${y}) matrix(.98 .42 -.96 .45 0 -1)`}>
              <Icon x="-9" y="-9" width="18" height="18" color="#d7d5e5" strokeWidth="1.8" />
            </g>
            <circle
              cx={x + 19}
              cy={y + 10}
              r="1.65"
              fill={agent?.enabled ? '#70d4ac' : '#797989'}
            />
          </g>
        )
      })}
      {[16, 8, 0].map((dy, i) => (
        <Tile key={dy} x={hub.x} y={hub.y + dy - 14} r={46 - i * 2} main />
      ))}
      <g transform="translate(254 73) matrix(1 .43 -.92 .47 0 0)">
        <Boxes x="-15" y="-15" width="30" height="30" color="#faf7ff" strokeWidth="1.8" />
      </g>
    </svg>
  )
}
