import { wardrobe } from './mascot-wardrobe.js';

// Use the source portrait at its original coordinates. Only the face and
// eyes are sampled. Hair, clothes, props and footwear have separate pivots.
const portrait = './assets/mascot-2-5d.png';
const asleep = './assets/mascot-blink-closed.png';
const face = `
  <g transform="translate(-4.9 -10.2) scale(.238)">
    <g clip-path="url(#@face)">
      <image href="${portrait}" width="1174" height="1339"/>
      <g clip-path="url(#@eyes)">
        <image href="${asleep}" width="1174" height="1339"/>
        <g data-joint="eyes">
          <image href="${portrait}" width="1174" height="1339" clip-path="url(#@eyes)"/>
        </g>
      </g>
    </g>
  </g>`;
const locks=`<path d="M61 89Q54 57 85 43Q126 17 172 42Q208 64 198 103Q178 131 141 66Q134 61 121 68Q63 136 61 89Z" fill="url(#@hair)"/>
  <path d="M69 94Q91 78 105 57M195 96Q167 88 161 66" stroke="#efae7c" stroke-opacity=".35" stroke-width="4" fill="none" stroke-linecap="round"/>`;
const longHair=`<path fill="url(#@hair)" stroke="#35141a" stroke-width="3" d="M59 90Q40 51 130 30Q217 44 202 99Q200 139 231 188Q241 232 171 241L164 231Q146 251 81 236Q34 232 31 194Q65 139 59 90Z"/>
  <path d="M55 175Q30 226 78 224M206 157Q240 215 196 220" stroke="#bc7654" stroke-width="5" fill="none" stroke-opacity=".45"/>`;
const base=`<path d="M29 260Q28 244 48 242Q58 230 75 239Q120 225 178 237Q208 230 216 244Q241 243 233 264Q226 278 194 273Q170 284 150 276Q122 289 106 276Q77 283 66 273Q37 282 29 260Z" fill="url(#@pearl)" stroke="#e4aa6a" stroke-width="2"/>
  <path d="M44 264Q40 249 56 251Q66 253 58 260M204 266Q223 253 209 251Q199 249 201 257" stroke="#dfb184" stroke-width="4" fill="none"/>`;
const cyberBase=`<ellipse cx="130" cy="260" rx="88" ry="16" fill="#171432" stroke="#00f3f9" stroke-width="5"/>
  <ellipse cx="130" cy="264" rx="76" ry="11" fill="none" stroke="#fe3bcd" stroke-width="4" stroke-dasharray="33 8"/>`;

export function buildPortrait(outfit, prefix) {
  const art = wardrobe(outfit);
  const jewels = outfit==='cyberpunk' ? '' : [86,174].map(x=>`<g data-joint="jewel" data-x="${x}">
    <path d="M${x} 125v12" stroke="#f2a40a" stroke-width="3"/>
    <circle cx="${x}" cy="139" r="5" fill="url(#@gold)"/></g>`).join('');
  const svg=`<svg class="mascot-puppet" viewBox="0 0 260 286" aria-hidden="true" focusable="false" stroke-linejoin="round">
    <defs>
      ${art.defs}
      <clipPath id="@face"><path d="M326 497L394 467Q444 400 525 344L580 350L616 328L752 482L807 488L795 556L743 589Q701 636 566 645Q423 640 392 587L340 558Z"/></clipPath>
      <clipPath id="@eyes"><ellipse cx="461" cy="512" rx="73" ry="55"/><ellipse cx="668" cy="512" rx="73" ry="55"/></clipPath>
    </defs>
    <g data-joint="float">
      <g data-joint="stand">${outfit==='cyberpunk'?cyberBase:base}</g>
      <g data-joint="figure">
        <g data-joint="hair">${longHair}</g>
        ${art.back || ''}
        ${art.shoes}
        <g data-joint="skirt">${art.hem}</g>
        <g data-joint="torso">${art.body}${art.belt}</g>
        <g data-joint="head">
          <ellipse cx="130" cy="88" rx="73" ry="61" fill="url(#@hair)"/>
          ${face}${locks}${jewels}
          <g data-joint="hat">${art.hat}</g>
        </g>
        <g data-joint="left">${art.left}</g>
        <g data-joint="right">${art.right}</g>
      </g>
    </g>
  </svg>`;
  // Unique IDs prevent duplicate SVG paints and clipping across dialogs.
  return {name:art.name, svg:svg.replaceAll('@',prefix+'-')};
}

export function gestureAt(kind, age) {
  const duration = { greet:2.5, celebrate:3.2, encourage:2.8, dress:1.3 }[kind] || 0;
  const p = duration ? Math.min(1, Math.max(0,age/duration)) : 1;
  const pulse = Math.sin(Math.PI*p)**2;
  const wave = Math.sin(p*Math.PI*6);
  return {
    finished: p>=1,
    wave: kind==='greet' ? pulse*(16+wave*19) : kind==='dress' ? pulse*(14+wave*10) : 0,
    nod: kind==='encourage' ? pulse*(1-Math.cos(p*Math.PI*6)) : pulse*.4,
    leap: kind==='celebrate' ? (1-Math.cos(p*6*Math.PI))*.5 : kind==='dress' ? pulse*.53 : 0,
    cheer: kind==='celebrate' ? pulse*(14+wave*6) : 0,
    tilt: kind==='encourage' ? pulse*6 : kind==='dress' ? wave*pulse*7 : 0
  };
}

const round = n => Math.round(n*100)/100;
const rotate = (angle,x,y) => `rotate(${round(angle)} ${x} ${y})`;
const move = (x,y) => `translate(${round(x)} ${round(y)})`;
export function bindJoints(svg) {
  const joints = {};
  const jewels = svg.querySelectorAll('[data-joint="jewel"]');
  const wings = svg.querySelectorAll('[data-joint="wing"]');
  const lights = svg.querySelectorAll('[data-joint="led"]');
  for (const node of svg.querySelectorAll('[data-joint]')) joints[node.dataset.joint]=node;
  const set = (joint,transform) => joints[joint]?.setAttribute('transform',transform);

  return (t,pose,blink,lookX,lookY,still=false) => {
    const {sin,cos} = Math;
    const bob = still?0:sin(t*2.1);
    const sway = still?0:sin(t*1.34);
    const flap = still?0:sin(t*3.1);
    // A brief independent wave every few seconds, with a rest between.
    const wave = still?0:Math.max(0,cos(t*.94-1.6))**6*(13+sin(t*10)*16);
    const lift = 13*pose.leap;
    set('float',move(1.9*sway,-3.4*bob));
    set('figure',move(0,-lift)+rotate(sway*1.45,130,249));
    set('hair',move(-3.6*sway,-2*bob)+rotate(3*sway+pose.tilt*.4,130,70));
    set('torso',move(0,-bob*2));
    set('skirt',rotate(-3.2*sway+pose.tilt*.6,130,179));
    const arm = 4*flap + Math.max(wave,pose.wave + pose.cheer);
    set('left',rotate(arm,99,153));
    // Counter-rotate the wrist to keep the open fan clear of the eyes.
    set('wrist',rotate(-.89*arm,53,155));
    set('right',rotate(-5*sway-pose.cheer-.22*pose.wave,161,153));
    set('head',move(lookX*3.7,-bob*2+lookY*2.6+pose.nod*4)+rotate(sway*3+lookX*5.6+pose.tilt,130,138));
    set('hat',move(0,-pose.leap*4)+rotate(-1.8*flap,130,66));
    set('eyes',move(lookX*5,524+lookY*3)+`scale(1 ${Math.max(.001,1-blink)}) translate(0 -524)`);
    set('fringe',rotate(10*flap,205,65));
    set('wand',rotate(11*flap,38,103));
    set('scarf',rotate(flap*8,130,147));
    for (const wing of wings) wing.setAttribute('transform',move(92,174)+`scale(${round(.93+.18*flap)} 1) translate(-92 -174)`);
    for (const jewel of jewels) jewel.setAttribute('transform',rotate(12*flap,Number(jewel.dataset.x),125));
    for (const led of lights) led.setAttribute('opacity',String(round(.84+flap*.16)));
  };
}
