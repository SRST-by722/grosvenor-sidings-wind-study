// Low precision solar coordinates in the equatorial frame, without refraction.
// The dates are away from clock changes. Use the site's clock, not the device's.
const rad=Math.PI/180;
const localClock=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'numeric',hourCycle:'h23'});
export function sunAt(date,minutes,{lat,lon}) {
  const noon=Date.parse(date+'T12:00:00Z');
  const offset=(Number(localClock.format(noon))-12)*60;
  const utcMinutes=minutes-offset;
  const day=noon/86400000+2440587.5-2451545+(utcMinutes-720)/1440;
  const g=(357.529+0.98560028*day)*rad;
  const lambda=(280.459+0.98564736*day+1.915*Math.sin(g)+.020*Math.sin(2*g))*rad;
  const tilt=(23.439-.00000036*day)*rad;
  const ra=Math.atan2(Math.cos(tilt)*Math.sin(lambda),Math.cos(lambda));
  const dec=Math.asin(Math.sin(tilt)*Math.sin(lambda));
  const ha=(280.46061837+360.98564736629*day+lon)*rad-ra;
  const phi=lat*rad;
  const east=-Math.cos(dec)*Math.sin(ha);
  const north=Math.sin(dec)*Math.cos(phi)-Math.cos(dec)*Math.cos(ha)*Math.sin(phi);
  const up=Math.sin(phi)*Math.sin(dec)+Math.cos(phi)*Math.cos(dec)*Math.cos(ha);
  return {azimuth:(Math.atan2(east,north)/rad+360)%360,elevation:Math.asin(up)/rad,
          direction:[east,up,-north],zone:offset?'BST':'GMT'};
}
