export function GET() {
  const loops=Array.from({length:6},(_,i)=>'<ellipse rx="18" ry="7.4" transform="rotate('+i*30+')"/>').join('');
  return new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-21 -21 42 42" fill="none" stroke="#23685e" stroke-width="1.35">'+loops+'</svg>',{headers:{'Content-Type':'image/svg+xml'}});
}
