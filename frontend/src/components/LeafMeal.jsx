/** A South Indian meal on a banana leaf, seen from above. */
export function LeafMeal({ className }) {
  return (
    <svg viewBox="0 0 600 440" className={className} aria-hidden="true">
      <defs>
        <clipPath id="leaf-shape"><path d="M22 232C40 96 190 44 372 52c128 6 196 74 208 160 6 96-96 176-250 182C170 400 40 356 22 232Z" /></clipPath>
        <linearGradient id="leaf" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5cbf74" />
          <stop offset="1" stopColor="#2c9254" />
        </linearGradient>
        <linearGradient id="dosa" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd98a" />
          <stop offset="0.5" stopColor="#f0aa3c" />
          <stop offset="1" stopColor="#c9791b" />
        </linearGradient>
        <radialGradient id="idli" cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e6e2d3" />
        </radialGradient>
        <radialGradient id="steel" cx="0.35" cy="0.3" r="0.9">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#aebbb5" />
        </radialGradient>
      </defs>

      <g transform="rotate(-8 300 220)">
        <path d="M22 232C40 96 190 44 372 52c128 6 196 74 208 160 6 96-96 176-250 182C170 400 40 356 22 232Z" fill="#06281a" opacity="0.25" transform="translate(6 16)" />
        <path d="M22 232C40 96 190 44 372 52c128 6 196 74 208 160 6 96-96 176-250 182C170 400 40 356 22 232Z" fill="url(#leaf)" />
        <path d="M22 232C180 206 400 200 580 212" stroke="#c9efc9" strokeWidth="7" fill="none" strokeLinecap="round" />
        <g clipPath="url(#leaf-shape)" stroke="#c9efc9" strokeOpacity="0.4" strokeWidth="2.5" fill="none" strokeLinecap="round">
          {[100, 160, 220, 280, 340, 400, 460, 520].map((x) => (
            <path key={x} d={`M${x} 216q24-70 64-${x > 440 ? 84 : 132}M${x} 218q24 70 64 ${x > 440 ? 88 : 138}`} />
          ))}
        </g>
      </g>

      <g transform="rotate(-22 236 170)">
        <rect x="106" y="146" width="272" height="66" rx="33" fill="#06281a" opacity="0.25" />
        <rect x="102" y="132" width="272" height="66" rx="33" fill="url(#dosa)" />
        <path d="M122 150c70-12 160-12 232 0" stroke="#fff1cc" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.8" />
        <g fill="#b5651d" opacity="0.5">
          <circle cx="160" cy="168" r="5" /><circle cx="208" cy="178" r="4" /><circle cx="258" cy="166" r="6" />
          <circle cx="304" cy="178" r="4" /><circle cx="338" cy="166" r="5" /><circle cx="184" cy="184" r="3" />
        </g>
      </g>

      {[[168, 296], [244, 320], [214, 250]].map(([x, y]) => (
        <g key={x}>
          <ellipse cx={x + 3} cy={y + 8} rx="43" ry="40" fill="#06281a" opacity="0.25" />
          <circle cx={x} cy={y} r="41" fill="url(#idli)" />
          <path d={`M${x - 22} ${y - 12}q14-18 34-14`} stroke="#fff" strokeWidth="6" strokeLinecap="round" fill="none" />
        </g>
      ))}

      <Bowl x={410} y={132} r={54} fill="#d9541e">
        <circle cx="396" cy="122" r="9" fill="#f7a43c" /><circle cx="424" cy="144" r="10" fill="#f58a2b" />
        <path d="M414 112q14-4 16 8-12 4-16-8ZM388 146q10-8 18 2-10 8-18-2Z" fill="#2c9254" />
      </Bowl>
      <Bowl x={372} y={258} r={44} fill="#f6f4e6">
        <g fill="#3b2a1a"><circle cx="360" cy="250" r="3" /><circle cx="380" cy="262" r="3" /><circle cx="370" cy="272" r="2.5" /><circle cx="386" cy="246" r="2.5" /></g>
        <path d="M366 238q14-6 18 6-14 6-18-6Z" fill="#2c9254" />
      </Bowl>

      {[[480, 236], [466, 306]].map(([x, y]) => (
        <g key={y} fill="none">
          <circle cx={x + 3} cy={y + 8} r="24" stroke="#06281a" strokeOpacity="0.25" strokeWidth="22" />
          <circle cx={x} cy={y} r="24" stroke="#b5651d" strokeWidth="24" />
          <path d={`M${x - 22} ${y - 14}q10-14 26-13`} stroke="#e7a45a" strokeWidth="6" strokeLinecap="round" />
        </g>
      ))}
    </svg>
  );
}

function Bowl({ x, y, r, fill, children }) {
  return (
    <g>
      <circle cx={x + 4} cy={y + 10} r={r} fill="#06281a" opacity="0.3" />
      <circle cx={x} cy={y} r={r} fill="url(#steel)" />
      <circle cx={x} cy={y} r={r - 9} fill={fill} />
      {children}
    </g>
  );
}
