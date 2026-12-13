// All pieces use the same shoulder, neck and wrist joints. The body is
// drawn in a 260 × 286 space. Hat and sleeve shapes belong to each design.
const paint = id => `url(#@${id})`;
const mirror = art => art + `<g transform="translate(260 0) scale(-1 1)">${art}</g>`;
const at = (x,y,art,scale=1) => `<g transform="translate(${x} ${y}) scale(${scale})">${art}</g>`;
const petals = (count,art) => Array.from({length:count},(_,i)=>`<g transform="rotate(${360*i/count})">${art}</g>`).join('');
const blossom = `<g stroke="#b73968" stroke-width=".65">${petals(5,'<path fill="url(#@petal)" d="M0 1Q-13-7-4-15L0-12L4-15Q13-7 0 1"/>')}</g><circle r="4" fill="url(#@gold)"/>`;
const sunflower = petals(12,'<path d="M0 0Q-9-7 0-17Q9-7 0 0" fill="url(#@gold)" stroke="#de820c" stroke-width=".6"/>') + '<circle r="7" fill="url(#@hair)"/>';
const leaf = `<path fill="url(#@maple)" stroke="#ac300d" stroke-width=".9" d="M0 13V6Q-9 11-14 6L-8 3Q-14 2-19-5L-9-4L-11-13L-3-7L0-20L4-7L12-13L9-4L19-6Q15 2 8 3L14 6Q9 11 2 6V13Z"/>
  <path d="M0 4V-12M0 3L-10-4M0 3L10-4" fill="none" stroke="#ffd067" stroke-width="1.4"/>`;
const snow = `<g stroke="white" stroke-width="2.7" stroke-linecap="round" fill="none">${petals(6,'<path d="M0 0V-17M-4-13L0-9L4-13"/>')}</g>`;
const crystal = `<path d="M0-19L12-5L0 19L-12-5Z" stroke="#465fc2" stroke-width="1.5" fill="url(#@prism)"/>
  <path d="M0-19L5-4L0 19L-4-4Z" fill="#f9ffff" opacity=".82"/><path d="M-12-5L0 19L-4-4Z" fill="#6167db" opacity=".68"/>`;
const bolt = `<path fill="#53fffa" stroke="#064876" d="M0-12L-10 2H-2L-5 12L10-4H2L7-12Z"/>`;
const motifs = {spring:blossom,summer:sunflower,autumn:leaf,winter:snow,skeleton:crystal,cyberpunk:bolt};
const fabric = {
  spring: ['#fff1ef','#ff9bb3','#cf3164','#891e51'],
  summer: ['#eafffd','#27dfd1','#008c99','#114571'],
  autumn: ['#fff09a','#ffb62b','#ed5810','#8c2008'],
  winter: ['#d3f7ff','#6fc8ff','#3564cb','#232976'],
  skeleton: ['#fcffff','#94fbff','#6aa6ff','#7547cc'],
  cyberpunk: ['#615588','#2f305d','#151731','#050922']
};

function defs(outfit) {
  const gradients = {
    cloth:fabric[outfit], pearl:['#fff','#fffdf9','#f6e9db','#cbb292'],
    gold:['#fff788','#ffd044','#e9820e','#8d410b'],
    hair:['#a66339','#69391f','#43201a','#231018'],
    skin:['#fff3d8','#ffd6b7','#f0a280','#b15e47'],
    petal:['#fffefe','#ffd6e0','#ff7ba7','#c63663'],
    maple:['#ffc234','#ff6f11','#d83708','#ad1a0a'],
    prism:['#ffffff','#9cfaff','#74adff','#bd77ff'],
    velvet:['#cf5875','#8c2049','#64143e','#3f1038']
  };
  return Object.entries(gradients).map(([name,colors])=>`<radialGradient id="@${name}" cx=".37" cy=".18" r=".9">
    ${colors.map((c,i)=>`<stop offset="${[0,.34,.78,1][i]}" stop-color="${c}"/>`).join('')}
  </radialGradient>`).join('');
}

const kimono = `<path fill="url(#@pearl)" stroke="#9c4a30" stroke-width="2" d="M94 184L93 158Q95 133 130 132Q165 133 167 158L166 184Z"/>
  <path d="M110 136L145 176M150 136L116 176" fill="none" stroke="#9e2132" stroke-width="14"/>
  <path d="M110 136L145 176M150 136L116 176" fill="none" stroke="url(#@cloth)" stroke-width="10"/>`;
const sash = `<rect x="89" y="175" width="82" height="22" rx="7" fill="url(#@velvet)" stroke="#51112f" stroke-width="2"/>
  <path stroke="#ffc85c" stroke-width="5" d="M89 185Q130 194 171 185"/>`;
const circlet = `<path fill="url(#@gold)" stroke="#82401b" stroke-width="2" d="M60 78Q126 33 200 78L198 63Q133 14 62 60Z"/>`;
const robeSleeve = `<path d="M104 148Q88 140 76 159L58 151Q39 151 45 182L55 223Q87 236 96 208L104 175Z" fill="url(#@cloth)" stroke="#8b3c33" stroke-width="2.3"/>
  <path d="M54 154Q39 177 58 223Q82 216 66 161Z" fill="url(#@velvet)" stroke="#ffdc8b" stroke-width="4"/>`;
const collection = {
  spring: {
    name:'桜の袴',
    hat:`${circlet}
      <path d="M159 48Q124 3 161 9L183 26Q214-1 221 31L218 66Q206 77 184 49Z" fill="url(#@velvet)" stroke="#881238" stroke-width="2.7"/>
      ${at(185,42,blossom,1.65)}${at(207,62,blossom,.95)}${at(62,77,blossom,.85)}
      <g data-joint="fringe"><path d="M204 70v27m7-29v21" stroke="#ffd570" stroke-width="3"/>${at(205,96,blossom,.5)}${at(212,89,blossom,.38)}</g>`,
    body: kimono + mirror(at(102,161,blossom,.53)) + sash,
    hem:`<path d="M96 183L66 234Q130 255 194 234L164 183Z" fill="url(#@velvet)" stroke="#62132e" stroke-width="3"/>
      ${mirror('<path d="M110 193L94 238L104 240L117 193M123 193L115 241H125L127 193" fill="#f897a8" opacity=".45"/>')}
      <path d="M69 230Q130 249 191 230" fill="none" stroke="#ffdb9c" stroke-width="4"/>
      ${at(156,225,blossom,.6)}${at(170,215,blossom,.38)}`,
    sleeve:robeSleeve + at(82,184,blossom,.82)+at(78,208,blossom,.54),
    back:mirror('<path fill="url(#@petal)" d="M82 66Q23 139 47 209L26 206L17 186Q35 84 82 66Z"/>')
  },
  summer: {
    name:'ひまわりのセーラー服',
    hat:`<path d="M71 54Q70 12 130 12Q188 12 189 54Z" fill="url(#@gold)" stroke="#bc6814" stroke-width="3"/>
      <path d="M70 36Q130 20 190 36V53H70Z" fill="url(#@cloth)"/>
      <path d="M29 72Q49 31 130 39Q210 31 231 72Q245 108 201 97Q195 62 130 61Q65 62 59 97Q18 108 29 72Z" stroke="#be6d19" stroke-width="3" fill="url(#@gold)"/>
      <path d="M36 75Q74 21 223 64" fill="none" stroke="#fff398" stroke-width="2.4" stroke-dasharray="4 4"/>
      ${at(186,50,sunflower,1.6)}${at(212,73,sunflower,.84)}`,
    body:`<path d="M97 189L90 157Q97 132 130 133Q163 132 170 157L163 189Z" fill="url(#@pearl)" stroke="#036882" stroke-width="2"/>
      <path d="M87 147L130 183L173 147L146 134L130 153L114 134Z" fill="url(#@cloth)" stroke="#005374" stroke-width="2"/>
      <path d="M93 147L130 177L167 147" fill="none" stroke="white" stroke-width="3"/>
      <path fill="url(#@gold)" d="M128 168L104 158L100 185L129 177L155 187L157 157Z"/>`,
    hem:`<path fill="url(#@cloth)" stroke="#0a6074" stroke-width="3" d="M96 183Q89 210 57 224Q117 260 203 224Q171 204 164 183Z"/>
      <path d="M69 221Q126 250 191 221M79 214Q125 239 181 214" fill="none" stroke="#eaffff" stroke-width="4"/>`,
    sleeve:`<path d="M107 149Q86 137 72 159L59 150Q44 153 46 170Q98 211 107 160Z" fill="url(#@pearl)" stroke="#096887" stroke-width="2.4"/>
      <path d="M61 147L50 177L64 182L76 154Z" fill="url(#@cloth)"/>`,
    back:mirror('<path d="M77 50Q18 120 52 169L40 201Q10 101 77 50" fill="url(#@cloth)"/>')
  },
  autumn: {
    name:'紅葉の晴れ着',
    hat:`<path fill="url(#@maple)" d="M62 67Q61 11 130 11Q195 12 198 67Z" stroke="#ab3a0b" stroke-width="3"/>
      ${mirror('<circle cx="55" cy="61" r="19" fill="url(#@gold)" stroke="#934413" stroke-width="2"/><path d="M60 67Q46 74 45 60Q47 49 55 54Q62 59 54 62" fill="none" stroke="#a95714" stroke-width="3"/>')}${circlet}
      <circle cx="130" cy="45" r="27" fill="url(#@gold)" stroke="#813112" stroke-width="2"/>${at(130,48,leaf,1.1)}${at(181,43,leaf,1.42)}`,
    body: kimono + mirror(at(103,162,leaf,.53)) + sash,
    hem:`<path d="M93 178L55 235Q130 259 205 235L167 178Z" fill="url(#@maple)" stroke="#97220e" stroke-width="2.4"/>
      ${mirror('<path d="M120 187Q109 222 62 232L76 204L102 182Z" fill="url(#@gold)" stroke="#fff5b9" stroke-width="3"/>'+at(89,210,leaf,.64))}
      <path d="M130 186L125 242M130 186L145 242" stroke="#ffcc64" stroke-width="4"/>`,
    sleeve:robeSleeve + at(84,185,leaf,.72)+at(74,204,leaf,.55)
  },
  winter: {
    name:'雪のケープコート',
    hat:`<path fill="url(#@cloth)" stroke="#2345a2" stroke-width="3" d="M55 67Q57 21 130 20Q202 21 205 67Z"/>
      <path d="M66 47L83 42L100 45L115 37L132 42L148 37L166 45L185 43L195 50" fill="none" stroke="white" stroke-width="4"/>
      <circle cx="130" cy="20" r="17" fill="url(#@pearl)" stroke="#739be0" stroke-width="2"/>
      ${mirror('<ellipse cx="61" cy="97" rx="17" ry="25" fill="url(#@pearl)" stroke="#5f89da" stroke-width="2"/>')}
      <path d="M60 78Q113 35 200 78" stroke="url(#@pearl)" stroke-width="22" stroke-linecap="round" fill="none"/>
      <circle cx="181" cy="67" r="19" fill="url(#@cloth)" stroke="white" stroke-width="3"/>${at(181,67,snow,.8)}`,
    back:`<g data-joint="scarf"><path d="M128 143Q232 149 221 87L245 118Q242 184 130 159Z" fill="url(#@velvet)" stroke="#b11949" stroke-width="3"/><path d="M218 112L242 133" stroke="#fff" stroke-width="7"/></g>`,
    body:`<path d="M107 132Q74 134 65 191Q115 214 130 163Q145 214 195 191Q186 134 153 132Z" fill="url(#@cloth)" stroke="#295394" stroke-width="2"/>
      <path d="M66 190Q113 213 130 163Q147 213 194 190" stroke="#f9ffff" stroke-width="10" fill="none"/>
      <path d="M97 139Q130 160 163 139" stroke="url(#@velvet)" stroke-width="17" stroke-linecap="round" fill="none"/>`,
    hem:`<path d="M99 151H161L185 233Q130 249 75 233Z" fill="url(#@cloth)" stroke="#234fa5" stroke-width="3"/>
      <path d="M76 231Q130 249 184 231M130 165V237" fill="none" stroke="url(#@pearl)" stroke-linecap="round" stroke-width="12"/>
      ${mirror(at(100,214,snow,.67))}<circle cx="130" cy="218" r="5" fill="url(#@gold)"/>`,
    sleeve:`<path d="M105 149Q86 136 71 163L58 154L46 176Q86 214 108 178" fill="url(#@cloth)" stroke="#253d89" stroke-width="2"/>
      <path d="M68 154L54 180" stroke="url(#@pearl)" stroke-width="16" stroke-linecap="round"/>`
  }
};

const special = {
  skeleton: {
    name:'プリズムの羽衣',
    back:mirror(`<g data-joint="wing">
      <path d="M92 180Q11 169 7 78Q55 81 93 159Q26 117 12 222Q81 222 92 180Z" fill="url(#@prism)" fill-opacity=".79" stroke="#466cc9" stroke-width="3"/>
      <path d="M10 83L74 161L33 137L51 117L89 170M20 210L71 165L40 177L42 196L88 181" stroke="#fff" fill="#7e70dc" fill-opacity=".42" stroke-width="3"/>
      ${at(34,140,crystal,.67)}</g>`),
    hat:`<path d="M66 74L52 27L98 45L130 13L162 45L208 27L194 74Q130 38 66 74Z" fill="url(#@prism)" stroke="#34449f" stroke-width="3"/>
      ${mirror(at(77,47,crystal,1.21)+at(101,44,crystal,.82))}
      ${at(130,39,crystal,1.72)}<path d="M63 75Q133 35 197 75" stroke="#fff" stroke-width="5" fill="none"/>
      <g data-joint="fringe">${at(202,77,crystal,.9)}${at(211,99,crystal,.58)}</g>`,
    body:`<path fill="url(#@prism)" stroke="#3b57b4" stroke-width="3" d="M98 133L130 156L162 133L173 171L158 187H102L87 171Z"/>
      ${mirror('<path d="M93 145L130 181L115 190Z" fill="#fff" opacity=".8" stroke="#50a9f4" stroke-width="2"/>')}`,
    hem:`<path fill="url(#@prism)" fill-opacity=".85" stroke="#6786dc" stroke-width="3" d="M94 175L46 223L87 222L86 245L130 234L174 245L173 222L214 223L166 175Z"/>
      ${mirror('<path d="M108 182L52 220L93 214L89 239L125 189Z" fill="url(#@prism)" stroke="white" stroke-width="3"/>')}
      ${at(130,215,crystal,2.06)}`,
    sleeve:`<path d="M101 145L65 161L56 148L43 173L61 202L66 184L88 198Z" fill="url(#@prism)" stroke="#5140bd" stroke-width="2.4"/>
      <path d="M61 197L74 163L87 190L95 154" fill="none" stroke="#fff" stroke-width="3"/>`
  },
  cyberpunk: {
    name:'ネオンライダー',
    hat:`${mirror(`<path d="M57 79L47 17Q46 8 55 13L105 40L88 57Z" fill="url(#@cloth)" stroke="#070a23" stroke-width="6"/>
      <path d="M60 58L57 25L88 42Z" fill="#ff37b9" stroke="#ff93df" stroke-width="3"/>
      <path d="M53 70L48 18L84 32" stroke="#23fffb" stroke-width="4" fill="none"/>`)}
      <path d="M59 89Q59 23 130 23Q201 23 201 89" fill="none" stroke="#110c2f" stroke-width="21"/>
      <path d="M59 89Q59 23 130 23Q201 23 201 89" fill="none" stroke="#50f9ff" stroke-width="5" stroke-dasharray="16 3"/>
      ${mirror(`<rect x="38" y="72" width="32" height="49" rx="13" fill="url(#@cloth)" stroke="#16082c" stroke-width="4"/>
        <rect x="44" y="78" width="20" height="37" rx="8" fill="#153064" stroke="#ed40c1" stroke-width="4"/>
        <g data-joint="led">${at(54,96,bolt,.83)}</g>`)}
      <path d="M213 111Q212 138 170 132" fill="none" stroke="#120c35" stroke-width="5"/>
      <rect x="157" y="127" width="21" height="9" rx="4" fill="#1b1536" stroke="#ff73cb" stroke-width="2"/>`,
    back:mirror(`<path fill="#0b0929" stroke="#1fe3ff" stroke-width="3" d="M79 161L52 233L93 211Z"/>
      <path d="M36 188L19 211H33L23 232L50 205H35L50 188Z" fill="#f53bbd"/>`),
    body:`<path fill="url(#@cloth)" stroke="#061329" stroke-width="3" d="M104 193L89 143L71 128L110 124L130 154L150 124L189 128L171 143L156 193Z"/>
      ${mirror('<path d="M82 131L119 161L114 185H101" fill="none" stroke="#fc42bf" stroke-width="5"/><path d="M91 135L123 156" stroke="#37ffff" stroke-width="3"/>')}
      <path d="M130 154V191" stroke="#bbc9f6" stroke-width="4"/>`,
    hem:`<path fill="#110f2e" stroke="#0b051d" stroke-width="4" d="M95 180L70 223L116 238L130 219L145 238L190 223L165 180Z"/>
      ${mirror('<path d="M97 190L81 218L113 229L123 201Z" fill="url(#@cloth)" stroke="#13deee" stroke-width="3"/><path d="M112 201L106 214M102 201L96 214" stroke="#ff50cd" stroke-width="4"/>')}
      <rect x="87" y="182" width="86" height="16" rx="5" fill="#663779" stroke="#11092d" stroke-width="2"/>`,
    sleeve:`<path d="M106 145L87 142L75 155L58 145L38 163L59 194H89L108 176Z" fill="url(#@cloth)" stroke="#100632" stroke-width="4"/>
      <path d="M52 179L67 151M61 190L76 155" stroke="#ff3cbd" stroke-width="5"/>
      <path d="M43 166L60 147M81 184L98 160" stroke="#16e8ff" stroke-width="4"/>`
  }
};

function handProp(key, motif) {
  // Wrist at (53,156). The good-luck fan or wand travels with the arm.
  if (key === 'skeleton' || key === 'winter') return `
    <path d="M52 171L40 108" stroke="url(#@gold)" stroke-width="8" stroke-linecap="round"/>
    <g data-joint="wand">${key === 'winter' ? '<circle cx="38" cy="103" r="22" fill="url(#@cloth)" stroke="white" stroke-width="3"/>' : ''}
    ${at(38,103,motif,1.33)}</g>`;
  if (key === 'cyberpunk') return `<g data-joint="wand">
    <path d="M40 114L19 130M36 103L15 120M62 106L57 121" stroke="#5bffff" stroke-width="3"/>
    ${at(37,103,bolt,1.85)}</g>`;
  return `<g transform="rotate(-15 52 157)">
    ${key==='summer' ?
      `<path d="M53 157V113" stroke="#9e5615" stroke-width="7"/><circle cx="53" cy="114" r="30" fill="url(#@cloth)" stroke="#ffefcf" stroke-width="4"/>
      ${at(53,113,motif,1.24)}` :
      `<path d="M53 159L12 114Q51 70 94 114Z" fill="url(#@gold)" stroke="#994112" stroke-width="3"/>
       <path d="M53 159L37 136M53 159V130M53 159L69 135" stroke="#8b4815" stroke-width="3"/>
       <text x="53" y="122" text-anchor="middle" font-size="23" font-weight="900" fill="#361528">内定</text>`}
    </g>`;
}

function scroll(key) {
  const neon=key==='cyberpunk';
  const band=neon?'#fd46cc':paint('gold');
  return `<g transform="rotate(12 215 157)">
    <rect x="197" y="97" width="39" height="101" rx="3" fill="${neon?'#121635':'#fff7d7'}" stroke="${neon?'#42ffed':'#80301b'}" stroke-width="3"/>
    <path d="M193 98H240M193 199H240" stroke="${band}" stroke-linecap="round" stroke-width="11"/>
    <text text-anchor="middle" fill="${neon?'#64ffff':'#361520'}" font-size="21" font-weight="900">
      <tspan x="216" y="125">就</tspan><tspan x="216" y="146">職</tspan><tspan x="216" y="167">成</tspan><tspan x="216" y="188">功</tspan>
    </text>
  </g>`;
}

export function wardrobe(key) {
  const design = collection[key] || special[key];
  const motif = motifs[key];
  const dark = key==='cyberpunk';
  const hand=`<ellipse cx="52" cy="154" rx="11" ry="12" fill="url(#@skin)" stroke="#a9543b" stroke-width="1.6"/>
    <ellipse cx="58" cy="150" rx="5" ry="6" fill="url(#@skin)"/>`;
  return {
    ...design, defs:defs(key),
    shoes:mirror(`<path d="M100 220H126V258H94Q84 247 100 242Z" fill="url(#@cloth)" stroke="#4a1734" stroke-width="3"/>
      <path d="M95 254H124M100 243H125" stroke="${dark?'#68fffc':'#ffedac'}" stroke-width="4"/>`),
    belt:`<circle cx="130" cy="186" r="17" fill="${dark?'#1c1235':paint('gold')}" stroke="${dark?'#ff64c4':'#b45e14'}" stroke-width="2"/>
      ${at(130,186,motif,.78)}`,
    left: design.sleeve + `<g data-joint="wrist">${handProp(key,motif)}${hand}</g>`,
    right:`<g transform="translate(260 0) scale(-1 1)">${design.sleeve}</g>`+scroll(key)+
      `<ellipse cx="196" cy="155" rx="7" ry="10" fill="url(#@skin)" stroke="#a9543b" stroke-width="1.5"/>`
  };
}
