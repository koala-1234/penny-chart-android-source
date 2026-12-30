export const ICONS=['M-6-5H6V5H-6Z M-3-8V-5 M3-8V-5 M-3 5V8 M3 5V8 M-9-2H-6 M6-2H9','M-8-3L0-8 8-3Z M-6-1V6 M0-1V6 M6-1V6 M-8 8H8','M2-9L-6 1H0L-2 9 6-2H0Z','M-7-2H-2V-7H2V-2H7V2H2V7H-2V2H-7Z','M-8 7V-3L-2 0V-4L4 0V-8H8V7Z','M-8-6H-5L-3 4H6L8-3H-4 M-1 7H0 M5 7H6','M-7-3H7L5 7H-5Z M-4-3L-1-8 M4-3L1-8','M-7-5H7V5H-7Z M-2-8V-5 M2-8V-5 M7-2H10 M7 2H10','M0-8L7-4V4L0 8-7 4V-4Z M-7-4L0 0 7-4 M0 0V8','M-8-1L0-8 8-1 M-6-2V8H6V-2 M-2 8V2H2V8','M0 6V8 M-4 3Q0-1 4 3 M-7 0Q0-7 7 0 M-9-3Q0-12 9-3'];
export const QUADRANTS={주도:'#65ce9c',둔화:'#e7c563',소외:'#ed8490',개선:'#7daafa'};
export function tint(hex,k,n){
 const m=/^#?(..)(..)(..)$/.exec(hex);if(!m||n<2)return hex;const [r,g,b]=[1,2,3].map(i=>parseInt(m[i],16)/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
 let h=0;if(d){h=max===r?((g-b)/d)%6:max===g?(b-r)/d+2:(r-g)/d+4;h*=60;if(h<0)h+=360;}
 const l=(max+min)/2,sat=d?d/(1-Math.abs(2*l-1)):0;
 const hue=(h+(k-(n-1)/2)*16+360)%360,light=Math.max(.5,Math.min(.8,l+(k%2?.07:-.04))),S=Math.max(.55,Math.min(.95,sat));
 const c=(1-Math.abs(2*light-1))*S,x=c*(1-Math.abs((hue/60)%2-1)),mm=light-c/2,[a,bb,cc]=hue<60?[c,x,0]:hue<120?[x,c,0]:hue<180?[0,c,x]:hue<240?[0,x,c]:hue<300?[x,0,c]:[c,0,x];
 return '#'+[a,bb,cc].map(v=>Math.round((v+mm)*255).toString(16).padStart(2,'0')).join('');
}

