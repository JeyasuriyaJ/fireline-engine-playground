// Adapted from yuvasri0912/ooty-hacks WindIndicator.tsx; see THIRD_PARTY.md.
export function WindIndicator({windDirectionDeg,windSpeedMps}:{windDirectionDeg:number;windSpeedMps:number}) {
 const from=((windDirectionDeg%360)+360)%360,to=(from+180)%360;
 return <div aria-label={`Wind FROM ${from} degrees, towards ${to} degrees`} style={{display:'flex',alignItems:'center',gap:10}}><svg width="48" height="48" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" fill="#111C18" stroke="#2D4D3F"/><text x="18" y="8" textAnchor="middle" fill="#94A39A" fontSize="6">N</text><g transform={`rotate(${to} 18 18)`}><line x1="18" y1="27" x2="18" y2="10" stroke="#22D3EE" strokeWidth="2.2"/><polygon points="18,7 14,14 22,14" fill="#22D3EE"/></g></svg><small>{windSpeedMps.toFixed(1)} m/s · FROM {from}° → {to}°</small></div>;
}
