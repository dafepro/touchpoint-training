// Top-down practice board. Ball travel is solid; a player's walking path is dashed.
export default function TacticalFrame({ pose }) {
  const pair = pose.startsWith('gate-pair-')
  const twoGates = pose.startsWith('gate-double-')
  const action = pose.replace(/^gate-(?:pair-|double-)?/, '')
  const beyond = ['collect', 'cross', 'scan'].includes(action)
  const playerX = action === 'stop-before' ? 77 : action === 'return' ? 67 : action === 'collect' ? 90 : beyond ? 126 : 37
  const playerY = action === 'collect' ? 65 : 47
  const ballX = action === 'stop-before' ? 87 : action === 'return' ? 56
    : action === 'collect' || action === 'strike' ? 146 : beyond ? 137 : action === 'touch' ? 64 : 51
  const ballY = twoGates && action === 'strike' ? 26 : 48
  return (
    <svg viewBox="0 0 168 94" aria-hidden="true" focusable="false" style={{ display: 'block', width: '100%', height: 'auto' }}>
      <rect width="168" height="94" rx="8" fill="#ecf1e4" />
      <path d="M8 12H160M8 82H160" stroke="#d1ddc5" strokeWidth="1.3" />
      <path d={twoGates ? 'M103 20V41M103 57V77' : 'M103 27V66'} stroke="#849671" strokeWidth="1.5" strokeDasharray="3 5" />
      {(twoGates ? [20, 41, 57, 77] : [27, 68]).map(y => <g key={y} transform={`translate(103 ${y})`}>
        <path d="M-6 4 0-6 6 4Z" fill="#d66d37" stroke="#874323" strokeWidth="1.4" />
        <path d="M-7 5H7" stroke="#874323" strokeWidth="2" strokeLinecap="round" />
      </g>)}
      {action === 'aim' && <path d={twoGates ? 'M53 45 99 32' : 'M53 45 99 46'} stroke="#9a542e" strokeWidth="2.5" strokeDasharray="2 4" strokeLinecap="round" />}
      {action === 'touch' && <path d="M47 48 57 48" stroke="#a54b25" strokeWidth="3" strokeLinecap="round" />}
      {action === 'strike' && <g stroke="#a54b25" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" fill="none">
        <path d={twoGates ? 'M51 48 133 28m-8-4 8 4-6 6' : 'M51 48H133m-7-5 7 5-7 5'} />
      </g>}
      {action === 'cross' && <path d="M44 53C67 58 83 47 99 47S116 51 121 48" stroke="#467054" strokeWidth="2.6" fill="none" strokeDasharray="4 4" strokeLinecap="round" />}
      {action === 'collect' && <path d="M46 54Q80 87 130 54m-7 0 7 0-1 7" stroke="#467054" fill="none" strokeWidth="2.6" strokeDasharray="4 3" strokeLinecap="round" />}
      {action === 'return' && <path d="M85 49Q86 64 70 63L37 54m4 6-5-6 8-1" stroke="#467054" fill="none" strokeWidth="2.6" strokeDasharray="4 3" strokeLinecap="round" />}
      {action === 'scan' && <g fill="none" stroke="#467054" strokeWidth="2" strokeLinecap="round">
        <path d="M129 35 135 28m-11 5 1-7m9 13 7-4" />
      </g>}
      {pair && <g transform="translate(155 48) rotate(180)">
        <ellipse rx="5" ry="9" fill="#b85b37" /><circle cx="1" cy="0" r="4" fill="#824228" />
      </g>}
      <g transform={`translate(${playerX} ${playerY})`}>
        <ellipse rx="6" ry="10" fill="#477653" /><circle cx="1.5" cy="0" r="4.7" fill="#234c36" />
      </g>
      <circle cx={ballX} cy={ballY} r="5.3" fill="#fffdf4" stroke="#313e30" strokeWidth="1.6" />
      <path d={`M${ballX} ${ballY - 2.8}l2.4 1.8-.9 2.7h-3l-.9-2.7z`} fill="#354434" />
    </svg>
  )
}
